import { useState } from 'react';
import { Banknote, CheckCircle2, Clock, Flame, Fuel, Layers, Printer } from 'lucide-react';
import type { PlantSettings, SaleOrder } from '../types';
import { formatCurrency, formatKg, paymentMethodLabel } from '../lib/utils';
import { Button } from './ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/Card';
import { DataTable, type DataTableColumn } from './ui/DataTable';
import { Input, Label, Select } from './ui/Input';
import { MetricCard } from './ui/MetricCard';
import { ReceiptPreview } from './ui/ReceiptPreview';
import { StatusBadge } from './ui/StatusBadge';

interface DesignSystemViewProps {
  settings: PlantSettings;
  sampleOrders: SaleOrder[];
}

const SAMPLE_FALLBACK_ORDERS: SaleOrder[] = [
  {
    id: 'sample_901',
    companyId: 'sample_company',
    receiptNumber: 'LPG-2026-0142',
    quantityKg: 12.5,
    unitPrice: 1250,
    totalAmount: 15625,
    paymentMethod: 'POS',
    paymentReference: 'POS-994201',
    customerName: 'Amina Bello',
    customerPhone: '0803 412 8890',
    cylinderNote: '12.5kg Steel Cylinder',
    status: 'PENDING_FILL',
    tankId: 'tank_primary_a',
    tankName: 'Primary Vessel A (15T)',
    cashierId: 'cashier_1',
    cashierName: 'Counter Cashier',
    attendantId: null,
    attendantName: null,
    createdAt: new Date().toISOString(),
    acceptedAt: null,
    completedAt: null,
  },
  {
    id: 'sample_902',
    companyId: 'sample_company',
    receiptNumber: 'LPG-2026-0141',
    quantityKg: 25,
    unitPrice: 1250,
    totalAmount: 31250,
    paymentMethod: 'BANK_TRANSFER',
    paymentReference: 'NIP-441028',
    customerName: 'Kano Grill Kitchen',
    customerPhone: '0809 771 2201',
    cylinderNote: '25kg Commercial',
    status: 'COMPLETED',
    tankId: 'tank_primary_a',
    tankName: 'Primary Vessel A (15T)',
    cashierId: 'cashier_1',
    cashierName: 'Counter Cashier',
    attendantId: 'attendant_1',
    attendantName: 'Bay Attendant',
    createdAt: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
    acceptedAt: new Date(Date.now() - 1000 * 60 * 16).toISOString(),
    completedAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
  },
  {
    id: 'sample_903',
    companyId: 'sample_company',
    receiptNumber: 'LPG-2026-0140',
    quantityKg: 6,
    unitPrice: 1250,
    totalAmount: 7500,
    paymentMethod: 'CASH',
    paymentReference: null,
    customerName: 'Walk-in Customer',
    customerPhone: null,
    cylinderNote: '6kg Camp Cylinder',
    status: 'CANCELLED',
    tankId: 'tank_primary_a',
    tankName: 'Primary Vessel A (15T)',
    cashierId: 'cashier_1',
    cashierName: 'Counter Cashier',
    attendantId: null,
    attendantName: null,
    createdAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    acceptedAt: null,
    completedAt: null,
  },
];

export function DesignSystemView({ settings, sampleOrders }: DesignSystemViewProps) {
  const [tableSearch, setTableSearch] = useState('');
  const [sampleQty, setSampleQty] = useState('12.5');
  const [sampleMethod, setSampleMethod] = useState('CASH');

  const rows = (sampleOrders.length > 0 ? sampleOrders.slice(0, 5) : SAMPLE_FALLBACK_ORDERS).filter(
    (o) =>
      !tableSearch.trim() ||
      o.receiptNumber.toLowerCase().includes(tableSearch.toLowerCase()) ||
      (o.customerName && o.customerName.toLowerCase().includes(tableSearch.toLowerCase()))
  );

  const previewOrder = rows[0] ?? SAMPLE_FALLBACK_ORDERS[0];

  const columns: DataTableColumn<SaleOrder>[] = [
    {
      id: 'receipt',
      header: 'Receipt #',
      sortValue: (r) => r.receiptNumber,
      cell: (r) => <span className="font-mono font-semibold tabular-nums">{r.receiptNumber}</span>,
    },
    {
      id: 'customer',
      header: 'Customer',
      sortValue: (r) => r.customerName ?? 'Walk-in',
      cell: (r) => <span>{r.customerName || 'Walk-in'}</span>,
    },
    {
      id: 'payment',
      header: 'Method',
      cell: (r) => <span className="text-muted-foreground">{paymentMethodLabel(r.paymentMethod)}</span>,
    },
    {
      id: 'status',
      header: 'Status',
      sortValue: (r) => r.status,
      cell: (r) => <StatusBadge status={r.status} />,
    },
    {
      id: 'qty',
      header: 'Weight',
      align: 'right',
      sortValue: (r) => r.quantityKg,
      cell: (r) => <span className="font-mono font-semibold tabular-nums">{formatKg(r.quantityKg)}</span>,
    },
    {
      id: 'total',
      header: 'Total',
      align: 'right',
      sortValue: (r) => r.totalAmount,
      cell: (r) => (
        <span className="font-mono font-semibold tabular-nums">
          {formatCurrency(r.totalAmount, settings.currencySymbol)}
        </span>
      ),
    },
  ];

  const colorTokens = [
    { name: 'Primary Navy', varName: '--primary', swatchClass: 'bg-primary', hex: '#0F172A' },
    { name: 'Emerald Accent', varName: '--accent', swatchClass: 'bg-accent', hex: '#059669' },
    { name: 'Canvas Background', varName: '--background', swatchClass: 'bg-background border border-border', hex: 'Theme Adaptive' },
    { name: 'Elevated Card', varName: '--card', swatchClass: 'bg-card border border-border', hex: 'Theme Adaptive' },
    { name: 'Pending (Amber)', varName: '--status-pending', swatchClass: 'bg-amber-500', hex: '#B45309 / #FBBF24' },
    { name: 'Completed (Emerald)', varName: '--status-completed', swatchClass: 'bg-emerald-600', hex: '#047857 / #34D399' },
    { name: 'Cancelled (Rose)', varName: '--status-cancelled', swatchClass: 'bg-rose-600', hex: '#BE123C / #FB7185' },
  ];

  return (
    <div className="space-y-6">
      {/* Intro Banner */}
      <Card>
        <CardContent className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-accent">
              <Layers className="w-4 h-4" />
              <span>Shadcn/UI Design System · Nigerian Naira ({settings.currencySymbol})</span>
            </div>
            <h2 className="text-lg font-bold tracking-tight mt-1">
              CalorGrid LPG Component &amp; Token Library
            </h2>
            <p className="text-xs text-muted-foreground mt-1 max-w-2xl">
              Built on Deep Navy (#0F172A) and Emerald (#059669 / #10B981) semantic CSS variables with Plus Jakarta Sans display headers, DM Sans UI text, and JetBrains Mono tabular telemetry.
            </p>
          </div>
          <div className="font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
            Active Rate: {formatCurrency(settings.defaultPricePerKg, settings.currencySymbol)}/kg
          </div>
        </CardContent>
      </Card>

      {/* Color Tokens & Typography */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Semantic Color Tokens</CardTitle>
            <CardDescription>CSS custom properties switching seamlessly between Light and Dark mode</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {colorTokens.map((tok) => (
              <div
                key={tok.varName}
                className="flex items-center gap-3 p-2.5 rounded-lg border border-border bg-muted/30"
              >
                <div className={`w-9 h-9 rounded-md shrink-0 ${tok.swatchClass}`} />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-foreground truncate">{tok.name}</div>
                  <div className="text-[11px] font-mono text-muted-foreground truncate">
                    {tok.varName} · {tok.hex}
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Status Badges &amp; Typography</CardTitle>
            <CardDescription>Explicit icon + label signaling with tabular numerals</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap gap-2">
              <StatusBadge status="PENDING_FILL" />
              <StatusBadge status="IN_PROGRESS" />
              <StatusBadge status="COMPLETED" />
              <StatusBadge status="CANCELLED" />
            </div>

            <div className="space-y-2 border-t border-border pt-4">
              <div className="text-xl font-bold font-display tracking-tight">
                Plus Jakarta Sans Display
              </div>
              <div className="text-sm text-muted-foreground">
                DM Sans Body — Clean operational scannability at 13px–15px.
              </div>
              <div className="text-base font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                JetBrains Mono · {formatCurrency(15625, settings.currencySymbol)} · 12.5 kg
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Metric Cards Specimen */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard
          label="Daily Revenue"
          value={formatCurrency(487500, settings.currencySymbol)}
          subtext="32 receipts issued today"
          icon={Banknote}
          tone="default"
        />
        <MetricCard
          label="LPG Dispensed"
          value="390 kg"
          subtext="29 cylinders completed"
          icon={Flame}
          tone="emerald"
        />
        <MetricCard
          label="Pending Fill Queue"
          value="4"
          subtext="Awaiting bay acceptance"
          icon={Clock}
          tone="amber"
        />
        <MetricCard
          label="Vessel Reserve"
          value="11,420 kg"
          subtext="76.1% capacity remaining"
          icon={Fuel}
          tone="default"
        />
      </div>

      {/* Buttons, Form Controls & Receipt Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Buttons &amp; Form Inputs</CardTitle>
            <CardDescription>Accessible focus rings, 40px+ touch targets, and tactile feedback</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="primary">Primary Navy</Button>
              <Button variant="emerald">
                <CheckCircle2 className="w-4 h-4" />
                <span>Emerald Action</span>
              </Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Cancel Order</Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-border pt-4">
              <div>
                <Label>Cylinder Weight (kg)</Label>
                <Input
                  type="number"
                  value={sampleQty}
                  onChange={(e) => setSampleQty(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
              <div>
                <Label>Payment Channel</Label>
                <Select value={sampleMethod} onChange={(e) => setSampleMethod(e.target.value)}>
                  <option value="CASH">Cash ({settings.currencySymbol})</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="POS">POS Terminal</option>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Thermal Receipt Preview</CardTitle>
            <CardDescription>80mm thermal layout rendered with Nigerian Naira</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-4">
            <ReceiptPreview order={previewOrder} docType="RECEIPT" settings={settings} />
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5" />
              <span>Test Print Preview</span>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Reusable DataTable Specimen */}
      <DataTable
        data={rows}
        columns={columns}
        rowKey={(r) => r.id}
        title="Advanced Data Table Specimen"
        description="Sortable columns, live search, tabular figures, and semantic status badges"
        searchValue={tableSearch}
        onSearchChange={setTableSearch}
        searchPlaceholder="Filter sample receipts..."
      />
    </div>
  );
}
