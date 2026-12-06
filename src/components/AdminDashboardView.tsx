import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  BarChart3,
  Calculator,
  Clock,
  Database,
  Flame,
  Fuel,
  Printer,
  Settings,
  Tablet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PlantSettings, ReportsSummary, SaleOrder, StorageTank } from '../types';
import {
  formatCurrency,
  formatDateTime,
  formatKg,
  paymentMethodLabel,
} from '../lib/utils';
import { Button } from './ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/Card';
import { DataTable, type DataTableColumn } from './ui/DataTable';
import { MetricCard } from './ui/MetricCard';
import { StatusBadge } from './ui/StatusBadge';
import type { PrintDocumentType } from './ui/ThermalPrintModal';

export type AdminQuickTarget = 'POS' | 'ATTENDANT' | 'INVENTORY' | 'REPORTS' | 'SETTINGS';

interface AdminDashboardViewProps {
  summary: ReportsSummary | null;
  orders: SaleOrder[];
  tanks: StorageTank[];
  settings: PlantSettings;
  onNavigate: (tab: AdminQuickTarget) => void;
  onOpenPrint: (order: SaleOrder, docType: PrintDocumentType) => void;
}

const PAYMENT_COLORS: Record<string, string> = {
  CASH: '#059669',
  BANK_TRANSFER: '#0F172A',
  POS: '#D97706',
};

export function AdminDashboardView({
  summary,
  orders,
  tanks,
  settings,
  onNavigate,
  onOpenPrint,
}: AdminDashboardViewProps) {
  const lowStockTanks = useMemo(
    () => tanks.filter((t) => t.currentStockKg <= t.lowStockThresholdKg),
    [tanks]
  );

  const totalStock = useMemo(
    () => tanks.reduce((acc, t) => acc + t.currentStockKg, 0),
    [tanks]
  );

  const totalCapacity = useMemo(
    () => tanks.reduce((acc, t) => acc + t.capacityKg, 0),
    [tanks]
  );

  // Last 7 days trend for Admin Dashboard
  const trend7Days = useMemo(() => {
    const series = summary?.dailySeries ?? [];
    return series.slice(-7).map((d) => ({
      ...d,
      shortDate: d.date.slice(5),
    }));
  }, [summary]);

  const paymentData = useMemo(() => {
    const breakdown = summary?.paymentBreakdown ?? [];
    return breakdown.map((b) => ({
      ...b,
      label: paymentMethodLabel(b.method),
      color: PAYMENT_COLORS[b.method] ?? '#64748B',
    }));
  }, [summary]);

  const totalPaymentRevenue = useMemo(
    () => paymentData.reduce((acc, p) => acc + p.totalAmount, 0),
    [paymentData]
  );

  const recentOrders = useMemo(() => orders.slice(0, 8), [orders]);

  const recentColumns: DataTableColumn<SaleOrder>[] = [
    {
      id: 'receipt',
      header: 'Receipt #',
      sortValue: (o) => o.receiptNumber,
      cell: (o) => (
        <span className="font-mono font-semibold text-foreground tabular-nums whitespace-nowrap">
          {o.receiptNumber}
        </span>
      ),
    },
    {
      id: 'createdAt',
      header: 'Time',
      sortValue: (o) => o.createdAt,
      cell: (o) => (
        <span className="font-mono tabular-nums text-muted-foreground whitespace-nowrap">
          {formatDateTime(o.createdAt)}
        </span>
      ),
    },
    {
      id: 'customer',
      header: 'Customer',
      cell: (o) => (
        <span className="whitespace-nowrap">{o.customerName || 'Walk-in Customer'}</span>
      ),
    },
    {
      id: 'payment',
      header: 'Payment',
      cell: (o) => (
        <span className="text-muted-foreground whitespace-nowrap">
          {paymentMethodLabel(o.paymentMethod)}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (o) => <StatusBadge status={o.status} />,
    },
    {
      id: 'weight',
      header: 'Volume',
      align: 'right',
      sortValue: (o) => o.quantityKg,
      cell: (o) => (
        <span className="font-mono font-semibold tabular-nums whitespace-nowrap">
          {formatKg(o.quantityKg)}
        </span>
      ),
    },
    {
      id: 'total',
      header: 'Total',
      align: 'right',
      sortValue: (o) => o.totalAmount,
      cell: (o) => (
        <span className="font-mono font-semibold tabular-nums whitespace-nowrap">
          {formatCurrency(o.totalAmount, settings.currencySymbol)}
        </span>
      ),
    },
    {
      id: 'actions',
      header: 'Receipt',
      align: 'right',
      cell: (o) => (
        <button
          type="button"
          onClick={() => onOpenPrint(o, 'RECEIPT')}
          aria-label={`Print receipt ${o.receiptNumber}`}
          className="w-8 h-8 rounded-lg border border-border inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer transition-colors"
        >
          <Printer className="w-3.5 h-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Low Stock Alert Banner */}
      {lowStockTanks.length > 0 && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                Low LPG Stock Alert ({lowStockTanks.length}{' '}
                {lowStockTanks.length === 1 ? 'Vessel' : 'Vessels'})
              </div>
              <div className="text-xs text-amber-800 dark:text-amber-300 mt-0.5 truncate">
                {lowStockTanks
                  .map((t) => `${t.name}: ${formatKg(t.currentStockKg)} remaining`)
                  .join(' · ')}
              </div>
            </div>
          </div>

          <Button
            variant="primary"
            size="sm"
            onClick={() => onNavigate('INVENTORY')}
            className="shrink-0"
          >
            <span>Restock Vessel</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Key Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard
          label="Today's Sales"
          value={formatCurrency(summary?.todayRevenue ?? 0, settings.currencySymbol)}
          subtext={`${summary?.todayOrdersCount ?? 0} receipts issued today`}
          icon={Banknote}
          tone="default"
        />
        <MetricCard
          label="Total Gas Sold (Today)"
          value={formatKg(summary?.todayVolumeKg ?? 0)}
          subtext={`${summary?.completedTodayCount ?? 0} fills completed today`}
          icon={Flame}
          tone="emerald"
        />
        <MetricCard
          label="Pending Fills"
          value={String((summary?.pendingFillsCount ?? 0) + (summary?.inProgressFillsCount ?? 0))}
          subtext={`${summary?.pendingFillsCount ?? 0} queued · ${summary?.inProgressFillsCount ?? 0} active`}
          icon={Clock}
          tone={(summary?.pendingFillsCount ?? 0) > 0 ? 'amber' : 'default'}
        />
        <MetricCard
          label="Current Stock"
          value={formatKg(totalStock)}
          subtext={`of ${formatKg(totalCapacity)} capacity across ${tanks.length} vessels`}
          icon={Fuel}
          tone={lowStockTanks.length > 0 ? 'amber' : 'emerald'}
        />
      </div>

      {/* Quick Actions */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs font-semibold text-muted-foreground">Quick Actions</div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="emerald" size="sm" onClick={() => onNavigate('POS')}>
              <Calculator className="w-3.5 h-3.5" />
              <span>New POS Sale</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => onNavigate('ATTENDANT')}>
              <Tablet className="w-3.5 h-3.5" />
              <span>Attendant Queue</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => onNavigate('INVENTORY')}>
              <Database className="w-3.5 h-3.5" />
              <span>Record Tank Delivery</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => onNavigate('REPORTS')}>
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Export Reports</span>
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('SETTINGS')}>
              <Settings className="w-3.5 h-3.5" />
              <span>Rates &amp; Staff</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* Recharts Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Sales Trend Chart (Last 7 Days) */}
        <Card className="lg:col-span-8">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Sales Trend (Last 7 Days)</CardTitle>
              <CardDescription>Daily LPG sales revenue ({settings.currencySymbol})</CardDescription>
            </div>
            <div className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
              7D Total:{' '}
              {formatCurrency(
                trend7Days.reduce((acc, d) => acc + d.revenue, 0),
                settings.currencySymbol
              )}
            </div>
          </CardHeader>
          <CardContent className="pt-5">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend7Days} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="lpgSalesGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis
                    dataKey="shortDate"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={64}
                    tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                    tickFormatter={(v: number) =>
                      v >= 1000 ? `${settings.currencySymbol}${(v / 1000).toFixed(0)}k` : `${settings.currencySymbol}${v}`
                    }
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--popover)',
                      borderColor: 'var(--border)',
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                      color: 'var(--popover-foreground)',
                    }}
                    formatter={(value) => [
                      formatCurrency(Number(value ?? 0), settings.currencySymbol),
                      'Revenue',
                    ]}
                    labelFormatter={(label) => `Date: ${String(label)}`}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#059669"
                    strokeWidth={2.25}
                    fill="url(#lpgSalesGradient)"
                    activeDot={{ r: 5, fill: '#059669' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Payment Method Breakdown (Cash vs Transfer vs POS) */}
        <Card className="lg:col-span-4 flex flex-col justify-between">
          <CardHeader>
            <CardTitle>Payment Method Breakdown</CardTitle>
            <CardDescription>Cash vs Bank Transfer vs POS share</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-44 w-full">
              {totalPaymentRevenue > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={paymentData}
                      dataKey="totalAmount"
                      nameKey="label"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {paymentData.map((entry) => (
                        <Cell key={entry.method} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--popover)',
                        borderColor: 'var(--border)',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                        color: 'var(--popover-foreground)',
                      }}
                      formatter={(value) =>
                        formatCurrency(Number(value ?? 0), settings.currencySymbol)
                      }
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                  No sales recorded in this window yet
                </div>
              )}
            </div>

            <div className="space-y-2.5 border-t border-border pt-3">
              {paymentData.map((item) => (
                <div key={item.method} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-foreground truncate">{item.label}</span>
                    <span className="text-muted-foreground tabular-nums">({item.count})</span>
                  </div>
                  <div className="font-mono font-semibold tabular-nums text-foreground whitespace-nowrap">
                    {formatCurrency(item.totalAmount, settings.currencySymbol)}{' '}
                    <span className="text-muted-foreground font-normal">
                      · {item.percentage}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Transactions Table */}
      <DataTable
        data={recentOrders}
        columns={recentColumns}
        rowKey={(o) => o.id}
        title="Recent Transactions"
        description="Latest receipts across all cashiers and payment channels"
        toolbarRight={
          <Button variant="outline" size="sm" onClick={() => onNavigate('REPORTS')}>
            <span>View Full Ledger</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        }
        emptyTitle="No transactions yet"
        emptyDescription="Sales recorded on the Cashier POS will appear here immediately."
      />
    </div>
  );
}
