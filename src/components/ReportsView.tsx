import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  Flame,
  Printer,
  Scale,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  OrderStatus,
  PaymentMethod,
  PlantSettings,
  ReportsSummary,
  SaleOrder,
  StockLedgerEntry,
} from '../types';
import {
  cn,
  formatCurrency,
  formatDateTime,
  formatKg,
  paymentMethodLabel,
} from '../lib/utils';
import { Button } from './ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/Card';
import { DataTable, type DataTableColumn } from './ui/DataTable';
import { Input, Select } from './ui/Input';
import { MetricCard } from './ui/MetricCard';
import { StatusBadge } from './ui/StatusBadge';
import type { PrintDocumentType } from './ui/ThermalPrintModal';

interface ReportsViewProps {
  summary: ReportsSummary | null;
  orders: SaleOrder[];
  ledger: StockLedgerEntry[];
  settings: PlantSettings;
  dateFrom: string;
  dateTo: string;
  onChangeDateRange: (from: string, to: string) => void;
  onOpenPrint: (order: SaleOrder, docType: PrintDocumentType) => void;
}

function isoDateDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export function ReportsView({
  summary,
  orders,
  ledger,
  settings,
  dateFrom,
  dateTo,
  onChangeDateRange,
  onOpenPrint,
}: ReportsViewProps) {
  const [reportTab, setReportTab] = useState<'SALES' | 'STOCK'>('SALES');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | PaymentMethod>('ALL');

  const todayIso = isoDateDaysAgo(0);

  const rangeStart = dateFrom <= dateTo ? dateFrom : dateTo;
  const rangeEnd = dateFrom <= dateTo ? dateTo : dateFrom;

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const orderDay = o.createdAt.slice(0, 10);
      if (orderDay < rangeStart || orderDay > rangeEnd) return false;
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (paymentFilter !== 'ALL' && o.paymentMethod !== paymentFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          o.receiptNumber.toLowerCase().includes(q) ||
          o.cashierName.toLowerCase().includes(q) ||
          (o.customerName && o.customerName.toLowerCase().includes(q)) ||
          (o.attendantName && o.attendantName.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [orders, rangeStart, rangeEnd, statusFilter, paymentFilter, search]);

  const filteredLedger = useMemo(() => {
    return ledger.filter((entry) => {
      const day = entry.createdAt.slice(0, 10);
      if (day < rangeStart || day > rangeEnd) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          entry.tankName.toLowerCase().includes(q) ||
          (entry.referenceCode && entry.referenceCode.toLowerCase().includes(q)) ||
          (entry.notes && entry.notes.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [ledger, rangeStart, rangeEnd, search]);

  const stockTotals = useMemo(() => {
    let restocked = 0;
    let sold = 0;
    let adjusted = 0;
    for (const entry of filteredLedger) {
      if (entry.movementType === 'RESTOCK') restocked += entry.quantityDeltaKg;
      else if (entry.movementType === 'SALE_DEDUCTION') sold += Math.abs(entry.quantityDeltaKg);
      else adjusted += entry.quantityDeltaKg;
    }
    return {
      restocked: Math.round(restocked * 100) / 100,
      sold: Math.round(sold * 100) / 100,
      adjusted: Math.round(adjusted * 100) / 100,
    };
  }, [filteredLedger]);

  function exportExcelCsv() {
    const lines: string[][] = [
      [`${settings.plantName} — Sales & Stock Movement Report`],
      [`Date Range`, `${rangeStart} to ${rangeEnd}`],
      [`Total Revenue`, `${settings.currencySymbol}${(summary?.periodRevenue ?? 0).toFixed(2)}`],
      [`Total Gas Sold (kg)`, `${(summary?.periodVolumeKg ?? 0).toFixed(2)}`],
      [`Total Orders`, `${summary?.periodOrdersCount ?? 0}`],
      [],
      ['--- SALES TRANSACTIONS ---'],
      [
        'Receipt Number',
        'Date',
        'Quantity (kg)',
        'Unit Price',
        'Total Amount',
        'Payment Method',
        'Payment Ref',
        'Status',
        'Cashier',
        'Attendant',
        'Customer',
        'Phone',
        'Vessel',
      ],
      ...filteredOrders.map((o) => [
        o.receiptNumber,
        o.createdAt,
        String(o.quantityKg),
        String(o.unitPrice),
        String(o.totalAmount),
        o.paymentMethod,
        o.paymentReference ?? '',
        o.status,
        o.cashierName,
        o.attendantName ?? '',
        o.customerName ?? '',
        o.customerPhone ?? '',
        o.tankName,
      ]),
      [],
      ['--- STOCK MOVEMENTS ---'],
      [
        'Timestamp',
        'Vessel',
        'Movement Type',
        'Delta (kg)',
        'Balance Before (kg)',
        'Balance After (kg)',
        'Reference',
        'Notes',
        'Operator',
      ],
      ...filteredLedger.map((l) => [
        l.createdAt,
        l.tankName,
        l.movementType,
        String(l.quantityDeltaKg),
        String(l.balanceBeforeKg),
        String(l.balanceAfterKg),
        l.referenceCode ?? '',
        l.notes ?? '',
        l.operatorName ?? 'System',
      ]),
    ];

    const csv =
      '\uFEFF' +
      lines
        .map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(','))
        .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `calorgrid-report-${rangeStart}-to-${rangeEnd}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function exportPdfPrint() {
    window.print();
  }

  const dailySeries = (summary?.dailySeries ?? []).map((d) => ({
    ...d,
    shortDate: d.date.slice(5),
  }));

  const avgUnitPrice =
    (summary?.periodVolumeKg ?? 0) > 0
      ? (summary?.periodRevenue ?? 0) / (summary?.periodVolumeKg ?? 1)
      : settings.defaultPricePerKg;

  const orderColumns: DataTableColumn<SaleOrder>[] = [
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
      header: 'Issued',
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
      sortValue: (o) => o.customerName ?? 'Walk-in',
      cell: (o) => <span className="whitespace-nowrap">{o.customerName || 'Walk-in'}</span>,
    },
    {
      id: 'payment',
      header: 'Payment',
      sortValue: (o) => o.paymentMethod,
      cell: (o) => <span className="whitespace-nowrap">{paymentMethodLabel(o.paymentMethod)}</span>,
    },
    {
      id: 'operators',
      header: 'Cashier / Attendant',
      cell: (o) => (
        <span className="text-muted-foreground whitespace-nowrap">
          <span>{o.cashierName}</span>
          {o.attendantName && <span className="opacity-70"> → {o.attendantName}</span>}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      sortValue: (o) => o.status,
      cell: (o) => <StatusBadge status={o.status} />,
    },
    {
      id: 'weight',
      header: 'Weight',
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
      id: 'print',
      header: 'Print',
      align: 'right',
      className: 'no-print',
      cell: (o) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => onOpenPrint(o, 'RECEIPT')}
            title="Print Thermal Receipt"
            className="w-7 h-7 rounded-md border border-border inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onOpenPrint(o, 'CONFIRMATION_SLIP')}
            title="Print Confirmation Slip"
            className="w-7 h-7 rounded-md border border-border inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const ledgerColumns: DataTableColumn<StockLedgerEntry>[] = [
    {
      id: 'createdAt',
      header: 'Timestamp',
      sortValue: (e) => e.createdAt,
      cell: (e) => (
        <span className="font-mono tabular-nums text-muted-foreground whitespace-nowrap">
          {formatDateTime(e.createdAt)}
        </span>
      ),
    },
    {
      id: 'tankName',
      header: 'Vessel',
      sortValue: (e) => e.tankName,
      cell: (e) => <span className="font-medium whitespace-nowrap">{e.tankName}</span>,
    },
    {
      id: 'movementType',
      header: 'Movement',
      sortValue: (e) => e.movementType,
      cell: (e) => {
        const positive = e.quantityDeltaKg > 0;
        return (
          <span
            className={cn(
              'inline-flex items-center gap-1 font-medium whitespace-nowrap',
              positive ? 'text-emerald-700 dark:text-emerald-400' : 'text-foreground'
            )}
          >
            {positive ? (
              <ArrowUpRight className="w-3.5 h-3.5" />
            ) : (
              <ArrowDownRight className="w-3.5 h-3.5" />
            )}
            <span>
              {e.movementType === 'SALE_DEDUCTION'
                ? 'Sale Deduction'
                : e.movementType === 'RESTOCK'
                ? 'Bulk Delivery'
                : 'Calibration'}
            </span>
          </span>
        );
      },
    },
    {
      id: 'ref',
      header: 'Reference / Notes',
      cell: (e) => (
        <span className="text-muted-foreground max-w-xs truncate block">
          {e.referenceCode && (
            <span className="font-mono font-semibold text-foreground mr-2">
              {e.referenceCode}
            </span>
          )}
          {e.notes && <span>{e.notes}</span>}
        </span>
      ),
    },
    {
      id: 'delta',
      header: 'Delta (kg)',
      align: 'right',
      sortValue: (e) => e.quantityDeltaKg,
      cell: (e) => {
        const positive = e.quantityDeltaKg > 0;
        return (
          <span
            className={cn(
              'font-mono font-semibold tabular-nums whitespace-nowrap',
              positive ? 'text-emerald-700 dark:text-emerald-400' : 'text-foreground'
            )}
          >
            {positive ? '+' : ''}
            {formatKg(e.quantityDeltaKg)}
          </span>
        );
      },
    },
    {
      id: 'balanceAfter',
      header: 'Balance After',
      align: 'right',
      sortValue: (e) => e.balanceAfterKg,
      cell: (e) => (
        <span className="font-mono tabular-nums text-muted-foreground whitespace-nowrap">
          {formatKg(e.balanceAfterKg)}
        </span>
      ),
    },
  ];

  return (
    <div id="report-print-area" className="space-y-6">
      {/* Date Range Filter + Excel / PDF Export Bar */}
      <Card className="p-4 no-print">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-muted rounded-lg">
              {[
                { label: 'Today', from: todayIso, to: todayIso },
                { label: 'Last 7 Days', from: isoDateDaysAgo(6), to: todayIso },
                { label: 'Last 30 Days', from: isoDateDaysAgo(29), to: todayIso },
              ].map((preset) => {
                const active = dateFrom === preset.from && dateTo === preset.to;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onChangeDateRange(preset.from, preset.to)}
                    className={cn(
                      'px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap',
                      active
                        ? 'bg-card text-foreground shadow-soft'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-muted-foreground hidden sm:block" />
              <Input
                type="date"
                value={dateFrom}
                max={todayIso}
                onChange={(e) => e.target.value && onChangeDateRange(e.target.value, dateTo)}
                aria-label="From date"
                className="h-9 w-36 text-xs font-mono"
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="date"
                value={dateTo}
                max={todayIso}
                onChange={(e) => e.target.value && onChangeDateRange(dateFrom, e.target.value)}
                aria-label="To date"
                className="h-9 w-36 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Button variant="outline" size="sm" onClick={exportExcelCsv}>
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>Export Excel (CSV)</span>
            </Button>
            <Button variant="primary" size="sm" onClick={exportPdfPrint}>
              <Download className="w-4 h-4" />
              <span>Export PDF</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* Print-only Header */}
      <div className="hidden print:block border-b border-slate-300 pb-4 mb-4">
        <div className="text-xl font-bold">{settings.plantName} — Sales &amp; Stock Report</div>
        <div className="text-xs text-slate-600 mt-1">
          Period: {rangeStart} to {rangeEnd} · Generated {new Date().toLocaleString()}
        </div>
      </div>

      {/* Period Sales Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard
          label="Period Sales Revenue"
          value={formatCurrency(summary?.periodRevenue ?? 0, settings.currencySymbol)}
          subtext={`${summary?.periodOrdersCount ?? 0} total orders (${rangeStart} → ${rangeEnd})`}
          icon={Banknote}
          tone="default"
        />
        <MetricCard
          label="Total Gas Sold"
          value={formatKg(summary?.periodVolumeKg ?? 0)}
          subtext={`${summary?.periodCompletedCount ?? 0} completed fills in period`}
          icon={Flame}
          tone="emerald"
        />
        <MetricCard
          label="Avg. Realized Rate"
          value={`${formatCurrency(avgUnitPrice, settings.currencySymbol)}/kg`}
          subtext={`Plant default: ${formatCurrency(settings.defaultPricePerKg, settings.currencySymbol)}/kg`}
          icon={Scale}
          tone="default"
        />
        <MetricCard
          label="Stock Inflow / Outflow"
          value={`+${formatKg(stockTotals.restocked)}`}
          subtext={`Sold -${formatKg(stockTotals.sold)} · Calib ${stockTotals.adjusted >= 0 ? '+' : ''}${formatKg(stockTotals.adjusted)}`}
          icon={ArrowUpRight}
          tone="emerald"
        />
      </div>

      {/* Charts Row: Recharts Revenue & Volume Bar Chart + Payment Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle>Sales Volume &amp; Revenue Trend</CardTitle>
            <CardDescription>
              Daily performance across selected range ({rangeStart} to {rangeEnd})
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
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
                      v >= 1000
                        ? `${settings.currencySymbol}${(v / 1000).toFixed(0)}k`
                        : `${settings.currencySymbol}${v}`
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
                  />
                  <Bar dataKey="revenue" fill="#059669" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-4 flex flex-col justify-between">
          <CardHeader>
            <CardTitle>Payment Summary</CardTitle>
            <CardDescription>Breakdown for selected period</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {(summary?.paymentBreakdown ?? []).map((item) => (
              <div key={item.method} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">
                    {paymentMethodLabel(item.method)}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-foreground">
                    {formatCurrency(item.totalAmount, settings.currencySymbol)}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-accent transition-all duration-300"
                    style={{ width: `${item.percentage}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>{item.count} transactions</span>
                  <span>{item.percentage}%</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Report Ledger Tabs: Sales Summary Table | Stock Movement Table */}
      <div className="space-y-3">
        <div className="flex items-center gap-1 p-1 bg-muted rounded-lg w-fit no-print">
          <button
            type="button"
            onClick={() => setReportTab('SALES')}
            className={cn(
              'px-4 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer',
              reportTab === 'SALES'
                ? 'bg-card text-foreground shadow-soft'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Sales Transactions ({filteredOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setReportTab('STOCK')}
            className={cn(
              'px-4 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer',
              reportTab === 'STOCK'
                ? 'bg-card text-foreground shadow-soft'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Stock Movement ({filteredLedger.length})
          </button>
        </div>

        {reportTab === 'SALES' ? (
          <DataTable
            data={filteredOrders}
            columns={orderColumns}
            rowKey={(o) => o.id}
            title="Sales Summary Ledger"
            description={`Showing ${filteredOrders.length} transactions between ${rangeStart} and ${rangeEnd}`}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Receipt, cashier, customer..."
            toolbarRight={
              <div className="flex flex-wrap items-center gap-2 no-print">
                <Select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'ALL' | OrderStatus)}
                  className="w-36 h-9 text-xs"
                  aria-label="Filter by status"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PENDING_FILL">Pending Fill</option>
                  <option value="IN_PROGRESS">Filling Active</option>
                  <option value="COMPLETED">Completed</option>
                </Select>

                <Select
                  value={paymentFilter}
                  onChange={(e) => setPaymentFilter(e.target.value as 'ALL' | PaymentMethod)}
                  className="w-36 h-9 text-xs"
                  aria-label="Filter by payment method"
                >
                  <option value="ALL">All Payments</option>
                  <option value="CASH">Cash</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="POS">POS Terminal</option>
                </Select>
              </div>
            }
          />
        ) : (
          <DataTable
            data={filteredLedger}
            columns={ledgerColumns}
            rowKey={(l) => l.id}
            title="Stock Movement Ledger"
            description={`Showing ${filteredLedger.length} tank movements between ${rangeStart} and ${rangeEnd}`}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Vessel, reference, notes..."
          />
        )}
      </div>
    </div>
  );
}
