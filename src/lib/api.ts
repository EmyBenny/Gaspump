import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseAuthUser,
} from 'firebase/auth';
import type {
  OrderStatus,
  PaymentMethod,
  PlantSettings,
  ReportsSummary,
  SaleOrder,
  StaffInvite,
  StockLedgerEntry,
  StockMovementType,
  StorageTank,
  User,
  UserRole,
} from '../types';
import { auth, db, googleProvider } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampStr(value: string | undefined | null, maxLen: number): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function toIso(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const fn = (value as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') return fn().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function toNullableIso(value: unknown): string | null {
  if (!value) return null;
  return toIso(value);
}

export function mapUserDoc(id: string, data: DocumentData): User {
  return {
    id,
    companyId: String(data.companyId ?? ''),
    fullName: String(data.fullName ?? ''),
    email: String(data.email ?? ''),
    role: (data.role as UserRole) ?? 'CASHIER',
    isActive: data.isActive !== false,
    createdAt: toIso(data.createdAt),
  };
}

export function mapInviteDoc(id: string, data: DocumentData): StaffInvite {
  return {
    id,
    companyId: String(data.companyId ?? ''),
    companyName: String(data.companyName ?? 'LPG Plant'),
    fullName: String(data.fullName ?? ''),
    email: String(data.email ?? ''),
    role: (data.role as UserRole) ?? 'CASHIER',
    isActive: data.isActive !== false,
    createdAt: toIso(data.createdAt),
  };
}

export function mapSettingsDoc(companyId: string, data: DocumentData): PlantSettings {
  return {
    companyId,
    ownerUid: data.ownerUid ? String(data.ownerUid) : undefined,
    plantName: String(data.plantName ?? 'CalorGrid LPG Plant'),
    plantAddress: String(data.plantAddress ?? ''),
    plantPhone: String(data.plantPhone ?? ''),
    currencySymbol: String(data.currencySymbol ?? '₦'),
    defaultPricePerKg: Number(data.defaultPricePerKg ?? 1250),
    lowStockThresholdKg: Number(data.lowStockThresholdKg ?? 1500),
    initialized: Boolean(data.initialized),
    updatedAt: toIso(data.updatedAt),
  };
}

export function mapTankDoc(id: string, data: DocumentData): StorageTank {
  return {
    id,
    companyId: String(data.companyId ?? ''),
    name: String(data.name ?? ''),
    capacityKg: Number(data.capacityKg ?? 0),
    currentStockKg: Number(data.currentStockKg ?? 0),
    lowStockThresholdKg: Number(data.lowStockThresholdKg ?? 1000),
    isActiveDispensing: Boolean(data.isActiveDispensing),
    updatedAt: toIso(data.updatedAt),
  };
}

export function mapOrderDoc(id: string, data: DocumentData): SaleOrder {
  return {
    id,
    companyId: String(data.companyId ?? ''),
    receiptNumber: String(data.receiptNumber ?? ''),
    quantityKg: Number(data.quantityKg ?? 0),
    unitPrice: Number(data.unitPrice ?? 0),
    totalAmount: Number(data.totalAmount ?? 0),
    paymentMethod: (data.paymentMethod as PaymentMethod) ?? 'CASH',
    paymentReference: data.paymentReference ? String(data.paymentReference) : null,
    customerName: data.customerName ? String(data.customerName) : null,
    customerPhone: data.customerPhone ? String(data.customerPhone) : null,
    cylinderNote: data.cylinderNote ? String(data.cylinderNote) : null,
    status: (data.status as OrderStatus) ?? 'PENDING_FILL',
    tankId: String(data.tankId ?? ''),
    tankName: String(data.tankName ?? ''),
    cashierId: String(data.cashierId ?? ''),
    cashierName: String(data.cashierName ?? ''),
    attendantId: data.attendantId ? String(data.attendantId) : null,
    attendantName: data.attendantName ? String(data.attendantName) : null,
    createdAt: toIso(data.createdAt),
    acceptedAt: toNullableIso(data.acceptedAt),
    completedAt: toNullableIso(data.completedAt),
  };
}

export function mapLedgerDoc(id: string, data: DocumentData): StockLedgerEntry {
  return {
    id,
    companyId: String(data.companyId ?? ''),
    tankId: String(data.tankId ?? ''),
    tankName: String(data.tankName ?? ''),
    movementType: (data.movementType as StockMovementType) ?? 'ADJUSTMENT',
    quantityDeltaKg: Number(data.quantityDeltaKg ?? 0),
    balanceBeforeKg: Number(data.balanceBeforeKg ?? 0),
    balanceAfterKg: Number(data.balanceAfterKg ?? 0),
    referenceCode: data.referenceCode ? String(data.referenceCode) : null,
    notes: data.notes ? String(data.notes) : null,
    operatorId: data.operatorId ? String(data.operatorId) : null,
    operatorName: data.operatorName ? String(data.operatorName) : null,
    createdAt: toIso(data.createdAt),
  };
}

export type SessionResolution =
  | { status: 'READY'; user: User; settings: PlantSettings }
  | { status: 'VERIFY_EMAIL'; email: string }
  | { status: 'NEEDS_SETUP'; email: string; suggestedName: string; hasLegacyUserDoc: boolean }
  | { status: 'INACTIVE'; email: string };

export async function signInWithGooglePopup(): Promise<FirebaseAuthUser> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function sendVerificationWithFallback(fbUser: FirebaseAuthUser): Promise<void> {
  if (typeof window !== 'undefined' && window.location.origin.startsWith('http')) {
    try {
      await sendEmailVerification(fbUser, {
        url: `${window.location.origin}/`,
        handleCodeInApp: false,
      });
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        !msg.includes('auth/unauthorized-continue-uri') &&
        !msg.includes('auth/invalid-continue-uri')
      ) {
        throw err;
      }
    }
  }
  await sendEmailVerification(fbUser);
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<{ user: FirebaseAuthUser; verificationSent: boolean; verificationError: string | null }> {
  const result = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  if (!result.user.emailVerified) {
    try {
      await sendVerificationWithFallback(result.user);
      return { user: result.user, verificationSent: true, verificationError: null };
    } catch (err) {
      return {
        user: result.user,
        verificationSent: false,
        verificationError: err instanceof Error ? err.message : String(err),
      };
    }
  }
  return { user: result.user, verificationSent: false, verificationError: null };
}

export async function signUpWithEmailPassword(
  fullName: string,
  email: string,
  password: string
): Promise<{ user: FirebaseAuthUser; verificationSent: boolean; verificationError: string | null }> {
  const normalizedEmail = email.trim().toLowerCase();
  const cleanName = clampStr(fullName, 100) || normalizedEmail.split('@')[0] || 'Operator';
  const result = await createUserWithEmailAndPassword(auth, normalizedEmail, password);

  // Send verification email immediately without waiting on profile metadata
  let verificationSent = false;
  let verificationError: string | null = null;
  try {
    await sendVerificationWithFallback(result.user);
    verificationSent = true;
  } catch (err) {
    verificationError = err instanceof Error ? err.message : String(err);
  }

  await updateProfile(result.user, { displayName: cleanName }).catch(() => undefined);
  return { user: result.user, verificationSent, verificationError };
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('No active sign-in session found.');
  }
  await sendVerificationWithFallback(auth.currentUser);
}

export async function reloadCurrentUser(): Promise<FirebaseAuthUser | null> {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  await auth.currentUser.getIdToken(true);
  return auth.currentUser;
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export async function resolveUserSession(fbUser: FirebaseAuthUser): Promise<SessionResolution> {
  const uid = fbUser.uid;
  const normalizedEmail = (fbUser.email ?? '').trim().toLowerCase();
  const displayName = clampStr(fbUser.displayName, 100) || normalizedEmail.split('@')[0] || 'Operator';

  if (!fbUser.emailVerified) {
    return { status: 'VERIFY_EMAIL', email: normalizedEmail };
  }

  const userRef = doc(db, 'users', uid);
  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  if (userSnap.exists()) {
    const rawUser = userSnap.data();
    if (!rawUser.companyId) {
      return {
        status: 'NEEDS_SETUP',
        email: normalizedEmail,
        suggestedName: clampStr(String(rawUser.fullName ?? displayName), 100) || displayName,
        hasLegacyUserDoc: true,
      };
    }

    const profile = mapUserDoc(userSnap.id, rawUser);
    if (!profile.isActive) {
      return { status: 'INACTIVE', email: profile.email };
    }

    const companyRef = doc(db, 'companies', profile.companyId);
    let companySnap;
    try {
      companySnap = await getDoc(companyRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `companies/${profile.companyId}`);
    }

    if (!companySnap.exists()) {
      return {
        status: 'NEEDS_SETUP',
        email: normalizedEmail,
        suggestedName: profile.fullName || displayName,
        hasLegacyUserDoc: true,
      };
    }

    return {
      status: 'READY',
      user: profile,
      settings: mapSettingsDoc(companySnap.id, companySnap.data()),
    };
  }

  // Check if this email has a pre-authorized staff invite from an existing company
  let inviteSnap;
  try {
    const q = query(
      collection(db, 'staffInvites'),
      where('email', '==', normalizedEmail),
      limit(10)
    );
    inviteSnap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'staffInvites');
  }

  const activeInviteDoc = inviteSnap.docs.find(
    (d) => d.data().isActive === true && Boolean(d.data().companyId)
  );

  if (activeInviteDoc) {
    const inviteData = activeInviteDoc.data();
    const companyId = String(inviteData.companyId);
    try {
      await setDoc(userRef, {
        uid,
        companyId,
        fullName: clampStr(String(inviteData.fullName ?? displayName), 100) || displayName,
        email: normalizedEmail,
        role: inviteData.role as UserRole,
        isActive: true,
        inviteId: activeInviteDoc.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const createdUser = await getDoc(userRef);
      const profile = mapUserDoc(uid, createdUser.data()!);

      const companySnap = await getDoc(doc(db, 'companies', companyId));
      const settings = companySnap.exists()
        ? mapSettingsDoc(companyId, companySnap.data())
        : mapSettingsDoc(companyId, { plantName: inviteData.companyName ?? 'LPG Plant' });

      return {
        status: 'READY',
        user: profile,
        settings,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
    }
  }

  // Verified new user with no company and no invite -> let them commission their own gas pump company
  return {
    status: 'NEEDS_SETUP',
    email: normalizedEmail,
    suggestedName: displayName,
    hasLegacyUserDoc: false,
  };
}

export function computeReportsSummary(
  orders: SaleOrder[],
  tanks: StorageTank[],
  options?: { days?: number; from?: string; to?: string }
): ReportsSummary {
  const todayPrefix = new Date().toISOString().slice(0, 10);
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

  let startIso: string;
  let endIso: string;

  if (options?.from && dateRegex.test(options.from) && options?.to && dateRegex.test(options.to)) {
    startIso = options.from <= options.to ? options.from : options.to;
    endIso = options.from <= options.to ? options.to : options.from;
  } else {
    const safeDays = Math.min(Math.max(options?.days ?? 7, 1), 90);
    const startDate = new Date();
    startDate.setUTCDate(startDate.getUTCDate() - (safeDays - 1));
    startIso = startDate.toISOString().slice(0, 10);
    endIso = todayPrefix;
  }

  const activeOrders = orders.filter((o) => o.status !== 'CANCELLED');
  const todayOrders = activeOrders.filter((o) => o.createdAt.slice(0, 10) === todayPrefix);
  const periodOrders = activeOrders.filter((o) => {
    const d = o.createdAt.slice(0, 10);
    return d >= startIso && d <= endIso;
  });

  const dailyBuckets = new Map<string, { revenue: number; volumeKg: number; ordersCount: number }>();
  for (const o of periodOrders) {
    const d = o.createdAt.slice(0, 10);
    const prev = dailyBuckets.get(d) ?? { revenue: 0, volumeKg: 0, ordersCount: 0 };
    dailyBuckets.set(d, {
      revenue: Math.round((prev.revenue + o.totalAmount) * 100) / 100,
      volumeKg: Math.round((prev.volumeKg + o.quantityKg) * 100) / 100,
      ordersCount: prev.ordersCount + 1,
    });
  }

  const dailySeries: ReportsSummary['dailySeries'] = [];
  const cursor = new Date(`${startIso}T00:00:00Z`);
  const endCursor = new Date(`${endIso}T00:00:00Z`);
  let guard = 0;
  while (cursor <= endCursor && guard < 90) {
    const key = cursor.toISOString().slice(0, 10);
    const found = dailyBuckets.get(key);
    dailySeries.push({
      date: key,
      revenue: found ? found.revenue : 0,
      volumeKg: found ? found.volumeKg : 0,
      ordersCount: found ? found.ordersCount : 0,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard++;
  }

  const totalPeriodRev = periodOrders.reduce((acc, o) => acc + o.totalAmount, 0);
  const methods: PaymentMethod[] = ['CASH', 'BANK_TRANSFER', 'POS'];
  const paymentBreakdown = methods.map((method) => {
    const matching = periodOrders.filter((o) => o.paymentMethod === method);
    const totalAmount = Math.round(matching.reduce((acc, o) => acc + o.totalAmount, 0) * 100) / 100;
    return {
      method,
      totalAmount,
      count: matching.length,
      percentage: totalPeriodRev > 0 ? Math.round((totalAmount / totalPeriodRev) * 1000) / 10 : 0,
    };
  });

  return {
    todayRevenue: Math.round(todayOrders.reduce((s, o) => s + o.totalAmount, 0) * 100) / 100,
    todayVolumeKg: Math.round(todayOrders.reduce((s, o) => s + o.quantityKg, 0) * 100) / 100,
    todayOrdersCount: todayOrders.length,
    periodRevenue: Math.round(totalPeriodRev * 100) / 100,
    periodVolumeKg: Math.round(periodOrders.reduce((s, o) => s + o.quantityKg, 0) * 100) / 100,
    periodOrdersCount: periodOrders.length,
    periodCompletedCount: periodOrders.filter((o) => o.status === 'COMPLETED').length,
    pendingFillsCount: orders.filter((o) => o.status === 'PENDING_FILL').length,
    inProgressFillsCount: orders.filter((o) => o.status === 'IN_PROGRESS').length,
    completedTodayCount: todayOrders.filter((o) => o.status === 'COMPLETED').length,
    totalInventoryKg: Math.round(tanks.reduce((s, t) => s + t.currentStockKg, 0) * 100) / 100,
    totalCapacityKg: Math.round(tanks.reduce((s, t) => s + t.capacityKg, 0) * 100) / 100,
    dailySeries,
    paymentBreakdown,
  };
}

export const api = {
  setupCompanyPlant: async (payload: {
    ownerFullName: string;
    plantName: string;
    plantAddress?: string;
    plantPhone?: string;
    currencySymbol: string;
    defaultPricePerKg: number;
    lowStockThresholdKg?: number;
    hasLegacyUserDoc?: boolean;
    cashierInvite?: { fullName: string; email: string } | null;
    attendantInvite?: { fullName: string; email: string } | null;
  }): Promise<{ user: User; settings: PlantSettings }> => {
    const current = auth.currentUser;
    if (!current || !current.email) throw new Error('Authentication required');
    const uid = current.uid;
    const normalizedEmail = current.email.trim().toLowerCase();

    const companyId = makeSafeId('cmp');
    const ownerName =
      clampStr(payload.ownerFullName || current.displayName, 100) ||
      normalizedEmail.split('@')[0] ||
      'Administrator';
    const plantName = clampStr(payload.plantName, 120) || 'LPG Gas Station';
    const plantAddress = clampStr(payload.plantAddress, 200) || 'Industrial Gas Corridor';
    const plantPhone = clampStr(payload.plantPhone, 40) || '+234 800 000 0000';
    const currencySymbol = clampStr(payload.currencySymbol, 6) || '₦';
    const defaultPricePerKg = Number(payload.defaultPricePerKg);
    const lowStockThresholdKg = Number(payload.lowStockThresholdKg ?? 1500);

    const companyRef = doc(db, 'companies', companyId);
    const userRef = doc(db, 'users', uid);

    // Phase 1: Atomically bind the new company and its founding ADMIN user
    try {
      const batch1 = writeBatch(db);
      batch1.set(companyRef, {
        companyId,
        ownerUid: uid,
        plantName,
        plantAddress,
        plantPhone,
        currencySymbol,
        defaultPricePerKg,
        lowStockThresholdKg,
        initialized: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (payload.hasLegacyUserDoc) {
        batch1.update(userRef, {
          companyId,
          fullName: ownerName,
          role: 'ADMIN',
          isActive: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch1.set(userRef, {
          uid,
          companyId,
          fullName: ownerName,
          email: normalizedEmail,
          role: 'ADMIN',
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch1.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `companies/${companyId}`);
    }

    // Phase 2: Seed initial vessels, initial ledger entries, and optional staff invites for this company
    try {
      const batch2 = writeBatch(db);
      const tankAId = 'tank_primary_a';
      const tankBId = 'tank_reserve_b';

      batch2.set(doc(db, 'companies', companyId, 'tanks', tankAId), {
        companyId,
        name: 'Primary Vessel A (15T)',
        capacityKg: 15000,
        currentStockKg: 11420,
        lowStockThresholdKg: 1500,
        isActiveDispensing: true,
        updatedAt: serverTimestamp(),
      });
      batch2.set(doc(db, 'companies', companyId, 'tanks', tankBId), {
        companyId,
        name: 'Reserve Vessel B (10T)',
        capacityKg: 10000,
        currentStockKg: 8600,
        lowStockThresholdKg: 1000,
        isActiveDispensing: false,
        updatedAt: serverTimestamp(),
      });
      batch2.set(doc(db, 'companies', companyId, 'stockLedger', makeSafeId('led')), {
        companyId,
        tankId: tankAId,
        tankName: 'Primary Vessel A (15T)',
        movementType: 'RESTOCK',
        quantityDeltaKg: 11420,
        balanceBeforeKg: 0,
        balanceAfterKg: 11420,
        referenceCode: 'INIT-VESSEL-A',
        notes: 'Initial commissioned bulk LPG stock',
        operatorId: uid,
        operatorName: ownerName,
        createdAt: serverTimestamp(),
      });
      batch2.set(doc(db, 'companies', companyId, 'stockLedger', makeSafeId('led')), {
        companyId,
        tankId: tankBId,
        tankName: 'Reserve Vessel B (10T)',
        movementType: 'RESTOCK',
        quantityDeltaKg: 8600,
        balanceBeforeKg: 0,
        balanceAfterKg: 8600,
        referenceCode: 'INIT-VESSEL-B',
        notes: 'Initial reserve bulk LPG stock',
        operatorId: uid,
        operatorName: ownerName,
        createdAt: serverTimestamp(),
      });

      if (payload.cashierInvite?.email.trim()) {
        batch2.set(doc(db, 'staffInvites', makeSafeId('inv')), {
          companyId,
          companyName: plantName,
          fullName: clampStr(payload.cashierInvite.fullName, 100) || 'Cashier Operator',
          email: payload.cashierInvite.email.trim().toLowerCase().slice(0, 120),
          role: 'CASHIER',
          isActive: true,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (payload.attendantInvite?.email.trim()) {
        batch2.set(doc(db, 'staffInvites', makeSafeId('inv')), {
          companyId,
          companyName: plantName,
          fullName: clampStr(payload.attendantInvite.fullName, 100) || 'Gas Attendant',
          email: payload.attendantInvite.email.trim().toLowerCase().slice(0, 120),
          role: 'ATTENDANT',
          isActive: true,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch2.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `companies/${companyId}/tanks`);
    }

    const [savedUser, savedCompany] = await Promise.all([getDoc(userRef), getDoc(companyRef)]);
    return {
      user: mapUserDoc(savedUser.id, savedUser.data()!),
      settings: mapSettingsDoc(savedCompany.id, savedCompany.data()!),
    };
  },

  updateSettings: async (
    companyId: string,
    payload: {
      plantName: string;
      plantAddress: string;
      plantPhone: string;
      currencySymbol: string;
      defaultPricePerKg: number;
      lowStockThresholdKg: number;
    }
  ): Promise<PlantSettings> => {
    const path = `companies/${companyId}`;
    try {
      const ref = doc(db, 'companies', companyId);
      await updateDoc(ref, {
        plantName: clampStr(payload.plantName, 120) || 'LPG Gas Station',
        plantAddress: clampStr(payload.plantAddress, 200) || 'Plant Corridor',
        plantPhone: clampStr(payload.plantPhone, 40) || 'N/A',
        currencySymbol: clampStr(payload.currencySymbol, 6) || '₦',
        defaultPricePerKg: Number(payload.defaultPricePerKg),
        lowStockThresholdKg: Number(payload.lowStockThresholdKg),
        initialized: true,
        updatedAt: serverTimestamp(),
      });
      const updated = await getDoc(ref);
      return mapSettingsDoc(updated.id, updated.data()!);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  listTanks: async (companyId: string): Promise<StorageTank[]> => {
    const path = `companies/${companyId}/tanks`;
    try {
      const snap = await getDocs(query(collection(db, 'companies', companyId, 'tanks'), limit(50)));
      return snap.docs
        .map((d) => mapTankDoc(d.id, d.data()))
        .sort(
          (a, b) =>
            Number(b.isActiveDispensing) - Number(a.isActiveDispensing) ||
            a.name.localeCompare(b.name)
        );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },

  createTank: async (
    companyId: string,
    payload: {
      name: string;
      capacityKg: number;
      currentStockKg: number;
      lowStockThresholdKg: number;
    }
  ): Promise<StorageTank> => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Authentication required');
    const tankId = makeSafeId('tank');
    const tankName = clampStr(payload.name, 100) || 'LPG Vessel';
    const path = `companies/${companyId}/tanks/${tankId}`;

    try {
      const batch = writeBatch(db);
      const tankRef = doc(db, 'companies', companyId, 'tanks', tankId);
      batch.set(tankRef, {
        companyId,
        name: tankName,
        capacityKg: Number(payload.capacityKg),
        currentStockKg: Number(payload.currentStockKg),
        lowStockThresholdKg: Number(payload.lowStockThresholdKg),
        isActiveDispensing: false,
        updatedAt: serverTimestamp(),
      });

      if (payload.currentStockKg > 0) {
        batch.set(doc(db, 'companies', companyId, 'stockLedger', makeSafeId('led')), {
          companyId,
          tankId,
          tankName,
          movementType: 'RESTOCK',
          quantityDeltaKg: Number(payload.currentStockKg),
          balanceBeforeKg: 0,
          balanceAfterKg: Number(payload.currentStockKg),
          referenceCode: 'TANK-INIT',
          notes: 'New tank commissioned',
          operatorId: uid,
          operatorName: clampStr(auth.currentUser?.displayName, 100) || 'Administrator',
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
      const created = await getDoc(tankRef);
      return mapTankDoc(created.id, created.data()!);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  activateTank: async (companyId: string, tankId: string): Promise<StorageTank> => {
    const path = `companies/${companyId}/tanks/${tankId}`;
    try {
      const snap = await getDocs(query(collection(db, 'companies', companyId, 'tanks'), limit(50)));
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.update(d.ref, {
          isActiveDispensing: d.id === tankId,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      const updated = await getDoc(doc(db, 'companies', companyId, 'tanks', tankId));
      return mapTankDoc(updated.id, updated.data()!);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  adjustTankStock: async (
    companyId: string,
    tankId: string,
    payload: {
      movementType: 'RESTOCK' | 'ADJUSTMENT';
      quantityDeltaKg: number;
      referenceCode?: string;
      notes?: string;
    }
  ): Promise<StorageTank> => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Authentication required');
    const tankRef = doc(db, 'companies', companyId, 'tanks', tankId);
    const path = `companies/${companyId}/tanks/${tankId}`;

    try {
      await runTransaction(db, async (tx) => {
        const tankSnap = await tx.get(tankRef);
        if (!tankSnap.exists()) {
          throw new Error('Tank not found');
        }
        const data = tankSnap.data();
        const before = Number(data.currentStockKg);
        const capacity = Number(data.capacityKg);
        const after = Math.round((before + payload.quantityDeltaKg) * 100) / 100;

        if (after < 0) {
          throw new Error('Adjustment would result in negative tank stock');
        }
        if (after > capacity) {
          throw new Error('Quantity exceeds maximum tank capacity');
        }

        tx.update(tankRef, {
          currentStockKg: after,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'companies', companyId, 'stockLedger', makeSafeId('led')), {
          companyId,
          tankId,
          tankName: clampStr(String(data.name ?? ''), 100) || 'Tank',
          movementType: payload.movementType,
          quantityDeltaKg: Number(payload.quantityDeltaKg),
          balanceBeforeKg: before,
          balanceAfterKg: after,
          referenceCode: clampStr(payload.referenceCode, 80),
          notes: clampStr(payload.notes, 200),
          operatorId: uid,
          operatorName: clampStr(auth.currentUser?.displayName, 100) || 'Administrator',
          createdAt: serverTimestamp(),
        });
      });

      const updated = await getDoc(tankRef);
      return mapTankDoc(updated.id, updated.data()!);
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('negative tank stock') ||
          error.message.includes('capacity') ||
          error.message === 'Tank not found')
      ) {
        throw error;
      }
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  createOrder: async (
    companyId: string,
    payload: {
      quantityKg: number;
      unitPrice: number;
      paymentMethod: PaymentMethod;
      paymentReference?: string;
      customerName?: string;
      customerPhone?: string;
      cylinderNote?: string;
      cashierName?: string;
    }
  ): Promise<SaleOrder> => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Authentication required');

    const qty = Math.round(Number(payload.quantityKg) * 100) / 100;
    const unitPrice = Math.round(Number(payload.unitPrice) * 100) / 100;
    if (!Number.isFinite(qty) || qty < 1 || qty > 100 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw new Error('Quantity must be between 1 kg and 100 kg with a valid unit price.');
    }

    let activeSnap;
    try {
      activeSnap = await getDocs(
        query(
          collection(db, 'companies', companyId, 'tanks'),
          where('isActiveDispensing', '==', true),
          limit(1)
        )
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `companies/${companyId}/tanks`);
    }

    if (activeSnap.empty) {
      throw new Error('No active dispensing tank configured.');
    }

    const tankRef = activeSnap.docs[0].ref;
    const orderId = makeSafeId('ord');
    const orderRef = doc(db, 'companies', companyId, 'saleOrders', orderId);
    const ledgerRef = doc(db, 'companies', companyId, 'stockLedger', makeSafeId('led'));
    const cashierName =
      clampStr(payload.cashierName ?? auth.currentUser?.displayName, 100) || 'Cashier';

    try {
      await runTransaction(db, async (tx) => {
        const tankSnap = await tx.get(tankRef);
        if (!tankSnap.exists() || tankSnap.data().isActiveDispensing !== true) {
          throw new Error('No active dispensing tank configured.');
        }

        const tankData = tankSnap.data();
        const beforeStock = Number(tankData.currentStockKg);
        if (beforeStock < qty) {
          throw new Error(
            'Insufficient LPG stock in the active dispensing tank. Switch or restock tank first.'
          );
        }

        const afterStock = Math.round((beforeStock - qty) * 100) / 100;
        const totalAmount = Math.round(qty * unitPrice * 100) / 100;
        const year = new Date().getUTCFullYear();
        const suffix = `${String(Date.now()).slice(-5)}${Math.floor(10 + Math.random() * 90)}`;
        const receiptNumber = `LPG-${year}-${suffix}`;
        const tankName = clampStr(String(tankData.name ?? ''), 100) || 'Active Vessel';

        tx.update(tankRef, {
          currentStockKg: afterStock,
          updatedAt: serverTimestamp(),
        });

        tx.set(orderRef, {
          companyId,
          receiptNumber,
          quantityKg: qty,
          unitPrice,
          totalAmount,
          paymentMethod: payload.paymentMethod,
          paymentReference: clampStr(payload.paymentReference, 100),
          customerName: clampStr(payload.customerName, 100),
          customerPhone: clampStr(payload.customerPhone, 40),
          cylinderNote: clampStr(payload.cylinderNote, 160),
          status: 'PENDING_FILL',
          tankId: tankSnap.id,
          tankName,
          cashierId: uid,
          cashierName,
          attendantId: null,
          attendantName: null,
          createdAt: serverTimestamp(),
          acceptedAt: null,
          completedAt: null,
        });

        tx.set(ledgerRef, {
          companyId,
          tankId: tankSnap.id,
          tankName,
          movementType: 'SALE_DEDUCTION',
          quantityDeltaKg: -qty,
          balanceBeforeKg: beforeStock,
          balanceAfterKg: afterStock,
          referenceCode: receiptNumber,
          notes: `POS sale (${payload.paymentMethod})`,
          operatorId: uid,
          operatorName: cashierName,
          createdAt: serverTimestamp(),
        });
      });

      const created = await getDoc(orderRef);
      return mapOrderDoc(created.id, created.data()!);
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('Insufficient LPG stock') ||
          error.message.includes('active dispensing tank'))
      ) {
        throw error;
      }
      handleFirestoreError(error, OperationType.CREATE, `companies/${companyId}/saleOrders/${orderId}`);
    }
  },

  acceptOrder: async (
    companyId: string,
    orderId: string,
    attendantName?: string
  ): Promise<SaleOrder> => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Authentication required');
    const orderRef = doc(db, 'companies', companyId, 'saleOrders', orderId);
    const resolvedName =
      clampStr(attendantName ?? auth.currentUser?.displayName, 100) || 'Gas Attendant';

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(orderRef);
        if (!snap.exists()) {
          throw new Error('Order not found');
        }
        if (snap.data().status !== 'PENDING_FILL') {
          throw new Error('This fill ticket has already been accepted or completed.');
        }
        tx.update(orderRef, {
          status: 'IN_PROGRESS',
          attendantId: uid,
          attendantName: resolvedName,
          acceptedAt: serverTimestamp(),
        });
      });
      const updated = await getDoc(orderRef);
      return mapOrderDoc(updated.id, updated.data()!);
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('already been accepted') || error.message === 'Order not found')
      ) {
        throw error;
      }
      handleFirestoreError(error, OperationType.UPDATE, `companies/${companyId}/saleOrders/${orderId}`);
    }
  },

  completeOrder: async (
    companyId: string,
    orderId: string,
    attendantName?: string
  ): Promise<SaleOrder> => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Authentication required');
    const orderRef = doc(db, 'companies', companyId, 'saleOrders', orderId);
    const resolvedName =
      clampStr(attendantName ?? auth.currentUser?.displayName, 100) || 'Gas Attendant';

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(orderRef);
        if (!snap.exists()) {
          throw new Error('Order not found');
        }
        const data = snap.data();
        if (data.status === 'COMPLETED') {
          throw new Error('This fill ticket is already marked as completed.');
        }
        if (data.status === 'CANCELLED') {
          throw new Error('Cancelled tickets cannot be completed.');
        }

        const updates: Record<string, unknown> = {
          status: 'COMPLETED',
          attendantId: data.attendantId ? String(data.attendantId) : uid,
          attendantName: data.attendantName ? String(data.attendantName) : resolvedName,
          acceptedAt: data.acceptedAt ?? serverTimestamp(),
          completedAt: serverTimestamp(),
        };
        tx.update(orderRef, updates);
      });
      const updated = await getDoc(orderRef);
      return mapOrderDoc(updated.id, updated.data()!);
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('marked as completed') ||
          error.message.includes('Cancelled') ||
          error.message === 'Order not found')
      ) {
        throw error;
      }
      handleFirestoreError(error, OperationType.UPDATE, `companies/${companyId}/saleOrders/${orderId}`);
    }
  },

  listUsers: async (companyId: string): Promise<User[]> => {
    try {
      const snap = await getDocs(
        query(collection(db, 'users'), where('companyId', '==', companyId), limit(200))
      );
      return snap.docs
        .map((d) => mapUserDoc(d.id, d.data()))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  },

  updateUser: async (
    id: string,
    payload: { fullName?: string; role?: UserRole; isActive?: boolean }
  ): Promise<void> => {
    const ref = doc(db, 'users', id);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new Error('Staff member not found');
      const existing = snap.data();
      await updateDoc(ref, {
        fullName: clampStr(payload.fullName ?? String(existing.fullName), 100) || 'Operator',
        role: payload.role ?? existing.role,
        isActive: payload.isActive !== undefined ? payload.isActive : Boolean(existing.isActive),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${id}`);
    }
  },

  listStaffInvites: async (companyId: string): Promise<StaffInvite[]> => {
    try {
      const snap = await getDocs(
        query(collection(db, 'staffInvites'), where('companyId', '==', companyId), limit(200))
      );
      return snap.docs
        .map((d) => mapInviteDoc(d.id, d.data()))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'staffInvites');
    }
  },

  createStaffInvite: async (
    companyId: string,
    companyName: string,
    payload: {
      fullName: string;
      email: string;
      role: UserRole;
    }
  ): Promise<StaffInvite> => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Authentication required');
    const inviteId = makeSafeId('inv');
    const normalizedEmail = payload.email.trim().toLowerCase().slice(0, 120);
    const fullName = clampStr(payload.fullName, 100) || normalizedEmail;
    const cleanCompanyName = clampStr(companyName, 120) || 'LPG Gas Station';

    try {
      const ref = doc(db, 'staffInvites', inviteId);
      await setDoc(ref, {
        companyId,
        companyName: cleanCompanyName,
        fullName,
        email: normalizedEmail,
        role: payload.role,
        isActive: true,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const created = await getDoc(ref);
      return mapInviteDoc(created.id, created.data()!);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `staffInvites/${inviteId}`);
    }
  },

  updateStaffInvite: async (
    id: string,
    payload: { fullName?: string; role?: UserRole; isActive?: boolean }
  ): Promise<void> => {
    const ref = doc(db, 'staffInvites', id);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new Error('Staff invite not found');
      const existing = snap.data();
      await updateDoc(ref, {
        fullName: clampStr(payload.fullName ?? String(existing.fullName), 100) || 'Operator',
        email: String(existing.email),
        role: payload.role ?? existing.role,
        isActive: payload.isActive !== undefined ? payload.isActive : Boolean(existing.isActive),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `staffInvites/${id}`);
    }
  },

  deleteStaffInvite: async (id: string): Promise<void> => {
    try {
      await deleteDoc(doc(db, 'staffInvites', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `staffInvites/${id}`);
    }
  },
};
