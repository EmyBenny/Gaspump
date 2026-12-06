import { useMemo, useState } from 'react';
import { CheckCircle2, Flame, Printer, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { PlantSettings, SaleOrder } from '../types';
import { api } from '../lib/api';
import { formatFirebaseUiError } from '../lib/firestoreErrors';
import {
  cn,
  formatCurrency,
  formatDateTime,
  formatKg,
  formatTimeAgo,
  paymentMethodLabel,
} from '../lib/utils';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { Input } from './ui/Input';
import { StatusBadge } from './ui/StatusBadge';

interface AttendantTabletViewProps {
  orders: SaleOrder[];
  settings: PlantSettings;
  attendantName?: string;
  wsConnected: boolean;
  onOrderUpdated: (order: SaleOrder) => void;
  onPrintConfirmation: (order: SaleOrder) => void;
}

type TabletFilterTab = 'PENDING' | 'COMPLETED_TODAY';

function isTodayIso(iso: string | null): boolean {
  if (!iso) return false;
  const target = new Date(iso);
  const now = new Date();
  return (
    target.getFullYear() === now.getFullYear() &&
    target.getMonth() === now.getMonth() &&
    target.getDate() === now.getDate()
  );
}

export function AttendantTabletView({
  orders,
  settings,
  attendantName,
  wsConnected,
  onOrderUpdated,
  onPrintConfirmation,
}: AttendantTabletViewProps) {
  const [activeTab, setActiveTab] = useState<TabletFilterTab>('PENDING');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [justCompletedOrder, setJustCompletedOrder] = useState<SaleOrder | null>(null);

  const pendingOrders = useMemo(
    () => orders.filter((o) => o.status === 'PENDING_FILL' || o.status === 'IN_PROGRESS'),
    [orders]
  );

  const completedTodayOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.status === 'COMPLETED' && isTodayIso(o.completedAt ?? o.createdAt)
      ),
    [orders]
  );

  const visibleOrders = useMemo(() => {
    const source = activeTab === 'PENDING' ? pendingOrders : completedTodayOrders;
    const q = search.trim().toLowerCase();
    if (!q) return source;
    return source.filter(
      (o) =>
        o.receiptNumber.toLowerCase().includes(q) ||
        (o.customerName && o.customerName.toLowerCase().includes(q))
    );
  }, [activeTab, pendingOrders, completedTodayOrders, search]);

  async function handleAcceptAndComplete(order: SaleOrder) {
    setError(null);
    setBusyId(order.id);
    try {
      const completed = await api.completeOrder(settings.companyId, order.id, attendantName);
      onOrderUpdated(completed);
      setJustCompletedOrder(completed);
    } catch (err) {
      setError(formatFirebaseUiError(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Tablet Control Bar — Portrait & Landscape Responsive */}
      <Card className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Segmented Filter Tabs: Pending | Completed Today */}
          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 p-1.5 bg-muted rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('PENDING')}
              className={cn(
                'h-12 px-5 rounded-lg text-sm sm:text-base font-semibold inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer whitespace-nowrap',
                activeTab === 'PENDING'
                  ? 'bg-card text-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <span>Pending</span>
              <span
                className={cn(
                  'font-mono text-xs sm:text-sm tabular-nums px-2 py-0.5 rounded-md font-bold',
                  activeTab === 'PENDING'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    : 'bg-background/70 text-muted-foreground'
                )}
              >
                {pendingOrders.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('COMPLETED_TODAY')}
              className={cn(
                'h-12 px-5 rounded-lg text-sm sm:text-base font-semibold inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer whitespace-nowrap',
                activeTab === 'COMPLETED_TODAY'
                  ? 'bg-card text-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <span>Completed Today</span>
              <span
                className={cn(
                  'font-mono text-xs sm:text-sm tabular-nums px-2 py-0.5 rounded-md font-bold',
                  activeTab === 'COMPLETED_TODAY'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-background/70 text-muted-foreground'
                )}
              >
                {completedTodayOrders.length}
              </span>
            </button>
          </div>

          {/* Search & Live Sync */}
          <div className="flex items-center gap-3 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-80">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Receipt No or Customer Name..."
                className="h-12 pl-10 pr-10 text-base rounded-xl"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="hidden sm:flex items-center gap-2 px-3 h-12 rounded-xl border border-border bg-muted/40 text-xs font-medium text-muted-foreground whitespace-nowrap shrink-0">
              <span
                className="w-2 h-2 rounded-full bg-emerald-500"
                aria-hidden="true"
              />
              <span>{wsConnected ? 'Live Queue' : 'Auto-Sync'}</span>
            </div>
          </div>
        </div>
      </Card>

      {/* Post-Completion Confirmation Banner with Print Confirmation Slip Option */}
      <AnimatePresence>
        {justCompletedOrder && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/80 dark:bg-emerald-950/40 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-bold text-emerald-950 dark:text-emerald-100">
                  Fill Completed — {justCompletedOrder.receiptNumber}
                </div>
                <div className="text-xs sm:text-sm text-emerald-800 dark:text-emerald-300 mt-0.5 tabular-nums">
                  {formatKg(justCompletedOrder.quantityKg)} dispensed for{' '}
                  {justCompletedOrder.customerName || 'Walk-in Customer'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <Button
                variant="emerald"
                size="tablet"
                onClick={() => onPrintConfirmation(justCompletedOrder)}
                className="h-12 px-5 text-sm font-bold flex-1 sm:flex-initial"
              >
                <Printer className="w-4 h-4" />
                <span>Print Confirmation Slip</span>
              </Button>
              <button
                type="button"
                onClick={() => setJustCompletedOrder(null)}
                aria-label="Dismiss completion notice"
                className="w-12 h-12 rounded-xl border border-emerald-200 dark:border-emerald-800 inline-flex items-center justify-center text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {error && (
        <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Large, Easy-to-Read Receipt Cards (Portrait 1-col / Landscape 2-3 col) */}
      {visibleOrders.length === 0 ? (
        <Card className="p-12 sm:p-16 text-center">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-muted text-muted-foreground flex items-center justify-center mb-4">
            <Flame className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-semibold text-foreground">
            {activeTab === 'PENDING'
              ? 'All pending receipts are cleared'
              : 'No fills completed today yet'}
          </h3>
          <p className="text-sm text-muted-foreground mt-1.5 max-w-md mx-auto">
            {activeTab === 'PENDING'
              ? 'New paid receipts from the Cashier POS will appear here immediately ready for filling.'
              : 'Completed cylinder fills from today will appear here for confirmation slip reprinting.'}
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {visibleOrders.map((order) => {
            const isBusy = busyId === order.id;
            const isPending = order.status !== 'COMPLETED';

            return (
              <motion.div
                key={order.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              >
                <Card className="p-5 sm:p-6 h-full flex flex-col justify-between gap-5">
                  <div className="space-y-4">
                    {/* Header: Receipt No + Status Badge */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-muted-foreground">
                          Receipt No
                        </div>
                        <div className="font-mono text-lg sm:text-xl font-bold text-foreground tabular-nums tracking-tight mt-0.5">
                          {order.receiptNumber}
                        </div>
                      </div>
                      <StatusBadge status={order.status} />
                    </div>

                    {/* Focal Quantity Readout */}
                    <div className="rounded-xl border border-border bg-muted/40 px-4 py-3.5 flex items-baseline justify-between gap-3">
                      <div>
                        <div className="text-xs font-medium text-muted-foreground">
                          Quantity to Fill
                        </div>
                        <div className="text-3xl sm:text-4xl font-extrabold font-mono tabular-nums text-foreground mt-0.5">
                          {formatKg(order.quantityKg)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-muted-foreground">Paid</div>
                        <div className="text-base font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                          {formatCurrency(order.totalAmount, settings.currencySymbol)}
                        </div>
                      </div>
                    </div>

                    {/* Clear Structured Info Grid: Customer, Time, Payment Method */}
                    <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm pt-1">
                      <div className="min-w-0">
                        <div className="text-xs text-muted-foreground">Customer</div>
                        <div className="font-semibold text-foreground truncate mt-0.5">
                          {order.customerName || 'Walk-in Customer'}
                        </div>
                        {order.customerPhone && (
                          <div className="font-mono text-xs text-muted-foreground tabular-nums truncate">
                            {order.customerPhone}
                          </div>
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="text-xs text-muted-foreground">Payment Method</div>
                        <div className="font-semibold text-foreground truncate mt-0.5">
                          {paymentMethodLabel(order.paymentMethod)}
                        </div>
                      </div>

                      <div className="min-w-0">
                        <div className="text-xs text-muted-foreground">
                          {isPending ? 'Issued Time' : 'Completed Time'}
                        </div>
                        <div className="font-mono text-xs sm:text-sm font-medium text-foreground tabular-nums mt-0.5">
                          {formatDateTime(
                            isPending ? order.createdAt : order.completedAt ?? order.createdAt
                          )}
                        </div>
                      </div>

                      <div className="min-w-0">
                        <div className="text-xs text-muted-foreground">
                          {isPending ? 'Wait Time' : 'Attendant'}
                        </div>
                        <div className="font-medium text-foreground truncate mt-0.5 tabular-nums">
                          {isPending
                            ? formatTimeAgo(order.createdAt)
                            : order.attendantName || 'Verified'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Large Touch-Friendly Primary Action */}
                  <div className="pt-1">
                    {isPending ? (
                      <Button
                        variant="emerald"
                        size="tablet"
                        disabled={isBusy}
                        onClick={() => handleAcceptAndComplete(order)}
                        className="w-full h-14 text-base font-bold rounded-xl"
                      >
                        <CheckCircle2 className="w-5 h-5" />
                        <span>{isBusy ? 'Completing Fill...' : 'Accept & Complete'}</span>
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="tablet"
                        onClick={() => onPrintConfirmation(order)}
                        className="w-full h-14 text-base font-semibold rounded-xl"
                      >
                        <Printer className="w-5 h-5" />
                        <span>Print Confirmation Slip</span>
                      </Button>
                    )}
                  </div>
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
