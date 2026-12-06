import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Calculator,
  ChevronDown,
  Database,
  Flame,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  Tablet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { onAuthStateChanged, type User as FirebaseAuthUser } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import type {
  PlantSettings,
  SaleOrder,
  StaffInvite,
  StockLedgerEntry,
  StorageTank,
  User,
  UserRole,
} from './types';
import {
  computeReportsSummary,
  mapInviteDoc,
  mapLedgerDoc,
  mapOrderDoc,
  mapSettingsDoc,
  mapTankDoc,
  mapUserDoc,
  resolveUserSession,
  signOutFirebase,
} from './lib/api';
import { auth, db } from './lib/firebase';
import {
  formatFirebaseUiError,
  handleFirestoreError,
  OperationType,
} from './lib/firestoreErrors';
import { cn, formatKg, formatTimeAgo } from './lib/utils';
import { AuthView } from './components/AuthView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { CashierPosView } from './components/CashierPosView';
import { AttendantTabletView } from './components/AttendantTabletView';
import { InventoryView } from './components/InventoryView';
import { ReportsView } from './components/ReportsView';
import { SettingsStaffView } from './components/SettingsStaffView';
import { DesignSystemView } from './components/DesignSystemView';
import { PageTransition } from './components/ui/PageTransition';
import { ThermalPrintModal, type PrintDocumentType } from './components/ui/ThermalPrintModal';

type AppTab =
  | 'DASHBOARD'
  | 'POS'
  | 'ATTENDANT'
  | 'INVENTORY'
  | 'REPORTS'
  | 'SETTINGS'
  | 'DESIGN_SYSTEM';

interface NavItem {
  id: AppTab;
  label: string;
  icon: typeof Calculator;
  roles: UserRole[];
  section: 'OPERATIONS' | 'MANAGEMENT';
}

interface PlantNotification {
  id: string;
  title: string;
  detail: string;
  createdAt: string;
  targetTab: AppTab;
  kind: 'PENDING' | 'COMPLETED' | 'ALERT';
  read: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'DASHBOARD', label: 'Admin Dashboard', icon: LayoutDashboard, roles: ['ADMIN'], section: 'OPERATIONS' },
  { id: 'POS', label: 'Cashier POS', icon: Calculator, roles: ['ADMIN', 'CASHIER'], section: 'OPERATIONS' },
  { id: 'ATTENDANT', label: 'Attendant Tablet', icon: Tablet, roles: ['ADMIN', 'ATTENDANT'], section: 'OPERATIONS' },
  { id: 'INVENTORY', label: 'Inventory & Tanks', icon: Database, roles: ['ADMIN', 'CASHIER'], section: 'MANAGEMENT' },
  { id: 'REPORTS', label: 'Sales & Reports', icon: BarChart3, roles: ['ADMIN', 'CASHIER'], section: 'MANAGEMENT' },
  { id: 'SETTINGS', label: 'Staff & Settings', icon: Settings, roles: ['ADMIN'], section: 'MANAGEMENT' },
  { id: 'DESIGN_SYSTEM', label: 'Design System', icon: Layers, roles: ['ADMIN'], section: 'MANAGEMENT' },
];

function defaultTabForRole(role: UserRole): AppTab {
  if (role === 'ADMIN') return 'DASHBOARD';
  if (role === 'ATTENDANT') return 'ATTENDANT';
  return 'POS';
}

function isoDateDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<'SIGN_IN' | 'VERIFY_EMAIL' | 'NEEDS_SETUP' | 'INACTIVE'>(
    'SIGN_IN'
  );
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [suggestedName, setSuggestedName] = useState<string | null>(null);
  const [hasLegacyUserDoc, setHasLegacyUserDoc] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<PlantSettings | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('POS');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Top bar popovers
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  // Domain state (synced in real time via company-scoped Firestore onSnapshot)
  const [tanks, setTanks] = useState<StorageTank[]>([]);
  const [orders, setOrders] = useState<SaleOrder[]>([]);
  const [ledger, setLedger] = useState<StockLedgerEntry[]>([]);
  const [staffUsers, setStaffUsers] = useState<User[]>([]);
  const [staffInvites, setStaffInvites] = useState<StaffInvite[]>([]);
  const [dateFrom, setDateFrom] = useState<string>(() => isoDateDaysAgo(6));
  const [dateTo, setDateTo] = useState<string>(() => isoDateDaysAgo(0));

  // Print modal
  const [printState, setPrintState] = useState<{
    order: SaleOrder | null;
    docType: PrintDocumentType;
  }>({ order: null, docType: 'RECEIPT' });

  // Live sync & notifications
  const [liveSyncActive, setLiveSyncActive] = useState(false);
  const [notifications, setNotifications] = useState<PlantNotification[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const knownOrderStateRef = useRef<Map<string, string>>(new Map());
  const initialOrdersLoadedRef = useRef(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) {
      window.clearTimeout(toastTimer.current);
    }
    toastTimer.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  const pushNotification = useCallback((entry: Omit<PlantNotification, 'read'>) => {
    setNotifications((prev) => [{ ...entry, read: false }, ...prev].slice(0, 15));
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const evaluateFirebaseUser = useCallback(async (fbUser: FirebaseAuthUser | null) => {
    setBootError(null);
    if (!fbUser) {
      setUser(null);
      setSettings(null);
      setPendingEmail(null);
      setSuggestedName(null);
      setHasLegacyUserDoc(false);
      setAuthMode('SIGN_IN');
      setOrders([]);
      setTanks([]);
      setLedger([]);
      setStaffUsers([]);
      setStaffInvites([]);
      setNotifications([]);
      setLiveSyncActive(false);
      initialOrdersLoadedRef.current = false;
      knownOrderStateRef.current.clear();
      setAuthReady(true);
      return;
    }

    try {
      const res = await resolveUserSession(fbUser);
      if (res.status === 'VERIFY_EMAIL') {
        setUser(null);
        setSettings(null);
        setPendingEmail(res.email);
        setAuthMode('VERIFY_EMAIL');
      } else if (res.status === 'INACTIVE') {
        setUser(null);
        setSettings(null);
        setPendingEmail(res.email);
        setAuthMode('INACTIVE');
      } else if (res.status === 'NEEDS_SETUP') {
        setUser(null);
        setSettings(null);
        setPendingEmail(res.email);
        setSuggestedName(res.suggestedName);
        setHasLegacyUserDoc(res.hasLegacyUserDoc);
        setAuthMode('NEEDS_SETUP');
      } else {
        setUser(res.user);
        setSettings(res.settings);
        setPendingEmail(null);
        setSuggestedName(null);
        setHasLegacyUserDoc(false);
        setActiveTab(defaultTabForRole(res.user.role));
      }
    } catch (err) {
      setUser(null);
      setSettings(null);
      setAuthMode('SIGN_IN');
      setBootError(formatFirebaseUiError(err));
    } finally {
      setAuthReady(true);
    }
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      void evaluateFirebaseUser(fbUser);
    });
    return unsub;
  }, [evaluateFirebaseUser]);

  // Company-scoped real-time Firestore onSnapshot listeners
  const userId = user?.id ?? null;
  const userRole = user?.role ?? null;
  const companyId = user?.companyId || settings?.companyId || null;
  const hasSettings = Boolean(settings);

  useEffect(() => {
    if (!authReady || !userId || !userRole || !companyId || !hasSettings) {
      setLiveSyncActive(false);
      return;
    }

    const unsubscribes: Array<() => void> = [];

    // 1. Live Company Settings
    const companyRef = doc(db, 'companies', companyId);
    unsubscribes.push(
      onSnapshot(
        companyRef,
        (snap) => {
          if (snap.exists()) {
            setSettings(mapSettingsDoc(snap.id, snap.data()));
          }
          setLiveSyncActive(true);
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, `companies/${companyId}`);
        }
      )
    );

    // 2. Live Company Tanks & Low-Stock Alerts
    const tanksQuery = query(collection(db, 'companies', companyId, 'tanks'), limit(50));
    unsubscribes.push(
      onSnapshot(
        tanksQuery,
        (snap) => {
          const tankList = snap.docs
            .map((d) => mapTankDoc(d.id, d.data()))
            .sort(
              (a, b) =>
                Number(b.isActiveDispensing) - Number(a.isActiveDispensing) ||
                a.name.localeCompare(b.name)
            );
          setTanks(tankList);
          const lowAlerts = tankList.filter((t) => t.currentStockKg <= t.lowStockThresholdKg);
          if (lowAlerts.length > 0) {
            setNotifications((prev) => [
              ...lowAlerts.map((t) => ({
                id: `low-${t.id}`,
                title: `Low LPG Stock: ${t.name}`,
                detail: `${formatKg(t.currentStockKg)} remaining (below ${formatKg(t.lowStockThresholdKg)})`,
                createdAt: t.updatedAt,
                targetTab: (userRole === 'ATTENDANT' ? 'ATTENDANT' : 'INVENTORY') as AppTab,
                kind: 'ALERT' as const,
                read: false,
              })),
              ...prev.filter((p) => !p.id.startsWith('low-')),
            ]);
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, `companies/${companyId}/tanks`);
        }
      )
    );

    // 3. Live Company Sale Orders (Cashier POS <-> Attendant Tablet <-> Admin Dashboard)
    const ordersQuery = query(
      collection(db, 'companies', companyId, 'saleOrders'),
      orderBy('createdAt', 'desc'),
      limit(300)
    );
    unsubscribes.push(
      onSnapshot(
        ordersQuery,
        (snap) => {
          const orderList = snap.docs.map((d) => mapOrderDoc(d.id, d.data()));
          setOrders(orderList);

          if (!initialOrdersLoadedRef.current) {
            const map = new Map<string, string>();
            for (const o of orderList) {
              map.set(o.id, o.status);
            }
            knownOrderStateRef.current = map;
            initialOrdersLoadedRef.current = true;
            return;
          }

          for (const o of orderList) {
            const prevStatus = knownOrderStateRef.current.get(o.id);
            if (!prevStatus) {
              knownOrderStateRef.current.set(o.id, o.status);
              if (o.status === 'PENDING_FILL') {
                showToast(`New Pending Fill: ${o.receiptNumber} (${formatKg(o.quantityKg)})`);
                pushNotification({
                  id: `ord-new-${o.id}`,
                  title: `Pending Fill: ${o.receiptNumber}`,
                  detail: `${formatKg(o.quantityKg)} queued by ${o.cashierName}`,
                  createdAt: o.createdAt,
                  targetTab: userRole === 'CASHIER' ? 'REPORTS' : 'ATTENDANT',
                  kind: 'PENDING',
                });
              }
            } else if (prevStatus !== o.status) {
              knownOrderStateRef.current.set(o.id, o.status);
              if (o.status === 'COMPLETED') {
                pushNotification({
                  id: `ord-done-${o.id}`,
                  title: `Fill Completed: ${o.receiptNumber}`,
                  detail: `${formatKg(o.quantityKg)} verified by ${o.attendantName ?? 'Attendant'}`,
                  createdAt: o.completedAt ?? new Date().toISOString(),
                  targetTab: userRole === 'ATTENDANT' ? 'ATTENDANT' : 'REPORTS',
                  kind: 'COMPLETED',
                });
              }
            }
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, `companies/${companyId}/saleOrders`);
        }
      )
    );

    // 4. Company Stock Ledger (Cashier & Admin)
    if (userRole === 'ADMIN' || userRole === 'CASHIER') {
      const ledgerQuery = query(
        collection(db, 'companies', companyId, 'stockLedger'),
        orderBy('createdAt', 'desc'),
        limit(250)
      );
      unsubscribes.push(
        onSnapshot(
          ledgerQuery,
          (snap) => {
            setLedger(snap.docs.map((d) => mapLedgerDoc(d.id, d.data())));
          },
          (error) => {
            handleFirestoreError(error, OperationType.LIST, `companies/${companyId}/stockLedger`);
          }
        )
      );
    }

    // 5. Company Staff Roster & Invites (Company Admin only)
    if (userRole === 'ADMIN') {
      const usersQuery = query(
        collection(db, 'users'),
        where('companyId', '==', companyId),
        limit(200)
      );
      unsubscribes.push(
        onSnapshot(
          usersQuery,
          (snap) => {
            setStaffUsers(
              snap.docs
                .map((d) => mapUserDoc(d.id, d.data()))
                .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            );
          },
          (error) => {
            handleFirestoreError(error, OperationType.LIST, 'users');
          }
        )
      );

      const invitesQuery = query(
        collection(db, 'staffInvites'),
        where('companyId', '==', companyId),
        limit(200)
      );
      unsubscribes.push(
        onSnapshot(
          invitesQuery,
          (snap) => {
            setStaffInvites(
              snap.docs
                .map((d) => mapInviteDoc(d.id, d.data()))
                .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            );
          },
          (error) => {
            handleFirestoreError(error, OperationType.LIST, 'staffInvites');
          }
        )
      );
    }

    return () => {
      for (const unsub of unsubscribes) {
        unsub();
      }
    };
  }, [authReady, userId, userRole, companyId, hasSettings, showToast, pushNotification]);

  const dashboardSummary = useMemo(
    () => (hasSettings ? computeReportsSummary(orders, tanks, { days: 7 }) : null),
    [hasSettings, orders, tanks]
  );

  const reports = useMemo(
    () => (hasSettings ? computeReportsSummary(orders, tanks, { from: dateFrom, to: dateTo }) : null),
    [hasSettings, orders, tanks, dateFrom, dateTo]
  );

  async function handleLogout() {
    setProfileOpen(false);
    setNotifOpen(false);
    await signOutFirebase();
  }

  const allowedNav = useMemo(() => {
    if (!user) return [];
    return NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  }, [user]);

  const operationsNav = allowedNav.filter((n) => n.section === 'OPERATIONS');
  const managementNav = allowedNav.filter((n) => n.section === 'MANAGEMENT');

  const pendingBadgeCount = useMemo(
    () => orders.filter((o) => o.status === 'PENDING_FILL').length,
    [orders]
  );

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-muted-foreground text-sm">
        Connecting to Firebase plant workspace...
      </div>
    );
  }

  if (!user || !settings) {
    return (
      <AuthView
        mode={authMode}
        pendingEmail={pendingEmail}
        suggestedName={suggestedName}
        hasLegacyUserDoc={hasLegacyUserDoc}
        bootError={bootError}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        onRecheckSession={async () => {
          await evaluateFirebaseUser(auth.currentUser);
        }}
        onSetupCompleted={({ user: commissionedUser, settings: commissionedSettings }) => {
          setUser(commissionedUser);
          setSettings(commissionedSettings);
          setPendingEmail(null);
          setSuggestedName(null);
          setHasLegacyUserDoc(false);
          setActiveTab(defaultTabForRole(commissionedUser.role));
        }}
      />
    );
  }

  const activeNavObj = allowedNav.find((n) => n.id === activeTab) || allowedNav[0];
  const roleLabel =
    user.role === 'ADMIN'
      ? 'Administrator'
      : user.role === 'CASHIER'
      ? 'Cashier POS'
      : 'Gas Attendant';

  const renderNavButton = (item: NavItem, closeDrawer = false) => {
    const Icon = item.icon;
    const active = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          setActiveTab(item.id);
          if (closeDrawer) setMobileMenuOpen(false);
        }}
        className={cn(
          'w-full h-10 px-3 rounded-lg flex items-center justify-between text-sm font-medium transition-colors cursor-pointer whitespace-nowrap',
          active
            ? 'bg-primary text-primary-foreground shadow-soft'
            : 'text-muted-foreground hover:bg-sidebar-accent hover:text-foreground'
        )}
      >
        <span className="flex items-center gap-2.5 truncate">
          <Icon className="w-4 h-4 shrink-0" />
          <span className="truncate">{item.label}</span>
        </span>
        {item.id === 'ATTENDANT' && pendingBadgeCount > 0 && (
          <span
            className={cn(
              'font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded font-semibold',
              active
                ? 'bg-accent text-accent-foreground'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
            )}
          >
            {pendingBadgeCount}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-62 lg:flex-col lg:fixed lg:inset-y-0 border-r border-sidebar-border bg-sidebar">
        <div className="h-14 px-5 flex items-center gap-2.5 border-b border-sidebar-border">
          <div className="w-7 h-7 rounded-lg bg-primary text-primary-foreground flex items-center justify-center shrink-0">
            <Flame className="w-4 h-4 text-emerald-400 dark:text-emerald-600" />
          </div>
          <span className="font-display font-bold text-sm tracking-tight truncate">
            {settings.plantName}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-5 overflow-y-auto" aria-label="Plant modules">
          {operationsNav.length > 0 && (
            <div className="space-y-1">
              <div className="px-3 pb-1 text-[11px] font-medium text-muted-foreground">
                Station Operations
              </div>
              {operationsNav.map((item) => renderNavButton(item))}
            </div>
          )}

          {managementNav.length > 0 && (
            <div className="space-y-1">
              <div className="px-3 pb-1 text-[11px] font-medium text-muted-foreground">
                Plant Management
              </div>
              {managementNav.map((item) => renderNavButton(item))}
            </div>
          )}
        </nav>

        <div className="p-3 border-t border-sidebar-border">
          <div className="rounded-lg border border-border bg-muted/40 p-2.5 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center shrink-0">
              {getInitials(user.fullName)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-foreground truncate">
                {user.fullName}
              </div>
              <div className="text-[11px] text-muted-foreground truncate">{roleLabel}</div>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile / Tablet Slide-over Navigation */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-slate-950/60"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-64 bg-sidebar border-r border-sidebar-border flex flex-col"
            >
              <div className="h-14 px-4 flex items-center justify-between border-b border-sidebar-border">
                <span className="font-display font-bold text-sm truncate">
                  {settings.plantName}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
                {operationsNav.length > 0 && (
                  <div className="space-y-1">
                    {operationsNav.map((item) => renderNavButton(item, true))}
                  </div>
                )}
                {managementNav.length > 0 && (
                  <div className="space-y-1 pt-2 border-t border-sidebar-border">
                    {managementNav.map((item) => renderNavButton(item, true))}
                  </div>
                )}
              </nav>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-62 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-14 sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-xs px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden w-9 h-9 rounded-lg border border-border inline-flex items-center justify-center text-foreground cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-muted-foreground hidden sm:inline whitespace-nowrap">
                {settings.plantName}
              </span>
              <span className="text-border hidden sm:inline">/</span>
              <h1 className="font-semibold text-foreground truncate">
                {activeNavObj?.label ?? 'Workspace'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Live Notifications Popover */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                aria-label="Plant notifications"
                className="relative h-9 w-9 rounded-lg border border-border bg-card text-foreground hover:bg-muted inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-slate-950 font-mono text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 mt-2 w-80 rounded-xl border border-border bg-popover text-popover-foreground shadow-elevated overflow-hidden z-50"
                  >
                    <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                      <span className="text-xs font-semibold">Live Plant Alerts</span>
                      {notifications.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
                          }
                          className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>

                    <div className="max-h-72 overflow-y-auto divide-y divide-border">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-muted-foreground">
                          No recent dispatch or tank alerts. Live receipts and vessel alerts appear here automatically.
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              setNotifications((prev) =>
                                prev.map((item) =>
                                  item.id === n.id ? { ...item, read: true } : item
                                )
                              );
                              if (allowedNav.some((nav) => nav.id === n.targetTab)) {
                                setActiveTab(n.targetTab);
                              }
                              setNotifOpen(false);
                            }}
                            className={cn(
                              'w-full text-left px-4 py-3 hover:bg-muted/60 transition-colors flex items-start gap-2.5 cursor-pointer',
                              !n.read && 'bg-muted/30'
                            )}
                          >
                            {n.kind === 'ALERT' && (
                              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-foreground truncate">
                                {n.title}
                              </div>
                              <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                                {n.detail}
                              </div>
                              <div className="text-[10px] font-mono text-muted-foreground mt-1">
                                {formatTimeAgo(n.createdAt)}
                              </div>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Theme Switch */}
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="h-9 px-3 rounded-lg border border-border bg-card text-foreground hover:bg-muted inline-flex items-center gap-2 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
            </button>

            {/* User Profile Menu */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="h-9 pl-1.5 pr-2.5 rounded-lg border border-border bg-card hover:bg-muted inline-flex items-center gap-2 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <span className="w-6 h-6 rounded-md bg-primary text-primary-foreground text-[11px] font-bold flex items-center justify-center">
                  {getInitials(user.fullName)}
                </span>
                <span className="hidden md:inline max-w-[120px] truncate">{user.fullName}</span>
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
              </button>

              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 mt-2 w-60 rounded-xl border border-border bg-popover text-popover-foreground shadow-elevated overflow-hidden z-50"
                  >
                    <div className="px-4 py-3 border-b border-border">
                      <div className="text-xs font-semibold truncate">{user.fullName}</div>
                      <div className="text-[11px] font-mono text-muted-foreground truncate mt-0.5">
                        {user.email}
                      </div>
                      <div className="text-[11px] text-accent font-medium mt-1">
                        {roleLabel} · {settings.plantName}
                      </div>
                    </div>

                    <div className="p-1.5 space-y-1">
                      {user.role === 'ADMIN' && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('SETTINGS');
                            setProfileOpen(false);
                          }}
                          className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-muted flex items-center gap-2 cursor-pointer"
                        >
                          <Settings className="w-3.5 h-3.5 text-muted-foreground" />
                          <span>Staff &amp; Plant Settings</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Live Toast Notification */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.16 }}
              className="fixed bottom-5 right-5 z-40 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-card px-4 py-3 shadow-elevated text-xs font-medium text-foreground"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          <PageTransition pageKey={activeTab}>
            {activeTab === 'DASHBOARD' && user.role === 'ADMIN' && (
              <AdminDashboardView
                summary={dashboardSummary}
                orders={orders}
                tanks={tanks}
                settings={settings}
                onNavigate={(tab) => setActiveTab(tab)}
                onOpenPrint={(order, docType) => setPrintState({ order, docType })}
              />
            )}

            {activeTab === 'POS' && (
              <CashierPosView
                settings={settings}
                cashierName={user.fullName}
                tanks={tanks}
                recentOrders={orders}
                onOrderCreated={(order) => {
                  setOrders((prev) =>
                    prev.some((o) => o.id === order.id) ? prev : [order, ...prev]
                  );
                  setPrintState({ order, docType: 'RECEIPT' });
                }}
                onReprintReceipt={(order) => setPrintState({ order, docType: 'RECEIPT' })}
              />
            )}

            {activeTab === 'ATTENDANT' && (
              <AttendantTabletView
                orders={orders}
                settings={settings}
                attendantName={user.fullName}
                wsConnected={liveSyncActive}
                onOrderUpdated={(updated) => {
                  setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
                }}
                onPrintConfirmation={(order) =>
                  setPrintState({ order, docType: 'CONFIRMATION_SLIP' })
                }
              />
            )}

            {activeTab === 'INVENTORY' && (
              <InventoryView
                tanks={tanks}
                ledger={ledger}
                settings={settings}
                userRole={user.role}
                onRefresh={async () => {
                  // Firestore onSnapshot automatically syncs updated tanks & ledger
                }}
              />
            )}

            {activeTab === 'REPORTS' && (
              <ReportsView
                summary={reports}
                orders={orders}
                ledger={ledger}
                settings={settings}
                dateFrom={dateFrom}
                dateTo={dateTo}
                onChangeDateRange={(from, to) => {
                  setDateFrom(from);
                  setDateTo(to);
                }}
                onOpenPrint={(order, docType) => setPrintState({ order, docType })}
              />
            )}

            {activeTab === 'SETTINGS' && user.role === 'ADMIN' && (
              <SettingsStaffView
                settings={settings}
                users={staffUsers}
                invites={staffInvites}
                currentUserId={user.id}
                onSettingsUpdated={(updated) => setSettings(updated)}
                onUsersRefresh={async () => {
                  // Firestore onSnapshot automatically syncs users & invites
                }}
              />
            )}

            {activeTab === 'DESIGN_SYSTEM' && user.role === 'ADMIN' && (
              <DesignSystemView settings={settings} sampleOrders={orders} />
            )}
          </PageTransition>
        </main>
      </div>

      {/* Thermal Receipt & Confirmation Slip Print Dialog */}
      <ThermalPrintModal
        order={printState.order}
        docType={printState.docType}
        settings={settings}
        onClose={() => setPrintState({ order: null, docType: 'RECEIPT' })}
      />
    </div>
  );
}
