import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Banknote,
  CreditCard,
  Fuel,
  Landmark,
  Minus,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  User as UserIcon,
} from 'lucide-react';
import type { PaymentMethod, PlantSettings, SaleOrder, StorageTank } from '../types';
import { api } from '../lib/api';
import { formatFirebaseUiError } from '../lib/firestoreErrors';
import {
  cn,
  formatCurrency,
  formatKg,
  formatTimeAgo,
  paymentMethodLabel,
} from '../lib/utils';
import { Button } from './ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/Card';
import { Input, Label } from './ui/Input';
import { ReceiptPreview } from './ui/ReceiptPreview';
import { StatusBadge } from './ui/StatusBadge';

interface CashierPosViewProps {
  settings: PlantSettings;
  cashierName: string;
  tanks: StorageTank[];
  recentOrders: SaleOrder[];
  onOrderCreated: (order: SaleOrder) => void;
  onReprintReceipt: (order: SaleOrder) => void;
}

const PRIMARY_PRESETS = [
  { kg: 5, label: '5 kg', tag: 'Small' },
  { kg: 12.5, label: '12.5 kg', tag: 'Standard' },
  { kg: 25, label: '25 kg', tag: 'Commercial' },
  { kg: 50, label: '50 kg', tag: 'Industrial' },
];

const SECONDARY_PRESETS = [3, 6, 100];

export function CashierPosView({
  settings,
  cashierName,
  tanks,
  recentOrders,
  onOrderCreated,
  onReprintReceipt,
}: CashierPosViewProps) {
  const [quantityKg, setQuantityKg] = useState<number>(12.5);
  const [unitPrice, setUnitPrice] = useState<number>(settings.defaultPricePerKg);
  const [priceEdited, setPriceEdited] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [paymentReference, setPaymentReference] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!priceEdited) {
      setUnitPrice(settings.defaultPricePerKg);
    }
  }, [settings.defaultPricePerKg, priceEdited]);

  const activeTank = tanks.find((t) => t.isActiveDispensing) || tanks[0];
  const validQty = Number.isFinite(quantityKg) && quantityKg >= 1 && quantityKg <= 100;
  const validPrice = Number.isFinite(unitPrice) && unitPrice > 0;
  const totalAmount = validQty && validPrice ? Math.round(quantityKg * unitPrice * 100) / 100 : 0;
  const insufficientStock = Boolean(activeTank && validQty && quantityKg > activeTank.currentStockKg);
  const lowStock = Boolean(
    activeTank && activeTank.currentStockKg <= activeTank.lowStockThresholdKg
  );
  const tankPct = activeTank
    ? Math.min(100, Math.max(0, (activeTank.currentStockKg / activeTank.capacityKg) * 100))
    : 0;
  const projectedStock =
    activeTank && validQty ? Math.max(0, Math.round((activeTank.currentStockKg - quantityKg) * 100) / 100) : activeTank?.currentStockKg ?? 0;

  // Live preview order object updated instantaneously before printing
  const previewOrder: SaleOrder = useMemo(() => {
    const year = new Date().getUTCFullYear();
    const nextSeq = String(recentOrders.length + 1).padStart(4, '0');
    return {
      id: 'preview',
      companyId: settings.companyId,
      receiptNumber: `LPG-${year}-${nextSeq}`,
      quantityKg: validQty ? quantityKg : 0,
      unitPrice: validPrice ? unitPrice : 0,
      totalAmount,
      paymentMethod,
      paymentReference: paymentReference.trim() || null,
      customerName: customerName.trim() || null,
      customerPhone: customerPhone.trim() || null,
      cylinderNote: null,
      status: 'PENDING_FILL',
      tankId: activeTank?.id ?? 'tank_primary_a',
      tankName: activeTank?.name ?? 'Primary Vessel A',
      cashierId: 'current',
      cashierName,
      attendantId: null,
      attendantName: null,
      createdAt: new Date().toISOString(),
      acceptedAt: null,
      completedAt: null,
    };
  }, [
    settings.companyId,
    recentOrders.length,
    validQty,
    quantityKg,
    validPrice,
    unitPrice,
    totalAmount,
    paymentMethod,
    paymentReference,
    customerName,
    customerPhone,
    activeTank,
    cashierName,
  ]);

  function adjustQty(delta: number) {
    setQuantityKg((prev) => {
      const base = Number.isFinite(prev) ? prev : 0;
      const next = Math.round((base + delta) * 10) / 10;
      return Math.min(100, Math.max(1, next));
    });
  }

  async function handleCheckout(e: FormEvent) {
    e.preventDefault();
    if (!validQty || !validPrice || insufficientStock || !activeTank) return;

    setError(null);
    setSubmitting(true);
    try {
      const created = await api.createOrder(settings.companyId, {
        quantityKg,
        unitPrice,
        paymentMethod,
        paymentReference: paymentReference.trim() || undefined,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        cashierName,
      });
      setPaymentReference('');
      setCustomerName('');
      setCustomerPhone('');
      onOrderCreated(created);
    } catch (err) {
      setError(formatFirebaseUiError(err));
    } finally {
      setSubmitting(false);
    }
  }

  const counterRecent = recentOrders.slice(0, 8);

  return (
    <div className="space-y-5">
      {/* Live Stock Balance Display */}
      {activeTank && (
        <Card className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={cn(
                'w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border',
                lowStock
                  ? 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-300'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300'
              )}
            >
              <Fuel className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>Live Stock Balance</span>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-foreground truncate">{activeTank.name}</span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 mt-0.5">
                <span className="text-xl font-extrabold font-mono tabular-nums text-foreground">
                  {formatKg(activeTank.currentStockKg)}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  of {formatKg(activeTank.capacityKg)} ({tankPct.toFixed(1)}%)
                </span>
                {validQty && !insufficientStock && (
                  <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                    → After sale: {formatKg(projectedStock)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="w-full md:w-72">
            <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-300',
                  lowStock ? 'bg-amber-500' : 'bg-accent'
                )}
                style={{ width: `${tankPct}%` }}
              />
            </div>
            {lowStock && (
              <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400 mt-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Low stock threshold reached — notify plant supervisor</span>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* 3-Column High-Speed Desktop Cashier Layout */}
      <form onSubmit={handleCheckout} className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Column 1: POS Checkout Pad (5/12 on xl, 7/12 on lg) */}
        <Card className="lg:col-span-7 xl:col-span-5">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Counter Sale Terminal</CardTitle>
              <CardDescription>Fast gas dispatch &amp; thermal receipt checkout</CardDescription>
            </div>
            <div className="text-right font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
              {formatCurrency(unitPrice || 0, settings.currencySymbol)}/kg
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            {error && (
              <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            {/* Quick Select Cylinder Buttons (5kg, 12.5kg, 25kg, 50kg) */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <Label className="mb-0">Quick Select Cylinder Weight</Label>
                <div className="flex items-center gap-1.5">
                  {SECONDARY_PRESETS.map((kg) => {
                    const active = Math.abs(quantityKg - kg) < 0.01;
                    return (
                      <button
                        key={kg}
                        type="button"
                        onClick={() => setQuantityKg(kg)}
                        className={cn(
                          'px-2 py-0.5 rounded text-[11px] font-mono font-medium border transition-colors cursor-pointer tabular-nums',
                          active
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'border-border text-muted-foreground hover:text-foreground hover:bg-muted'
                        )}
                      >
                        {kg}kg
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {PRIMARY_PRESETS.map((preset) => {
                  const active = Math.abs(quantityKg - preset.kg) < 0.01;
                  return (
                    <button
                      key={preset.kg}
                      type="button"
                      onClick={() => setQuantityKg(preset.kg)}
                      className={cn(
                        'h-16 px-3 rounded-xl border flex flex-col items-center justify-center transition-all cursor-pointer active:scale-[0.98]',
                        active
                          ? 'bg-primary text-primary-foreground border-primary shadow-soft'
                          : 'bg-muted/40 border-border text-foreground hover:bg-muted'
                      )}
                    >
                      <span className="font-mono text-base font-bold tabular-nums">
                        {preset.label}
                      </span>
                      <span
                        className={cn(
                          'text-[10px] mt-0.5',
                          active ? 'opacity-80' : 'text-muted-foreground'
                        )}
                      >
                        {preset.tag}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Large Quantity Input (kg) + Editable Unit Price */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
              <div className="sm:col-span-7">
                <Label>Quantity (kg) — 1 to 100 kg</Label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => adjustQty(-1)}
                    aria-label="Decrease 1 kg"
                    className="w-12 h-14 rounded-xl border border-input bg-card hover:bg-muted inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <div className="relative flex-1">
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      step="0.1"
                      value={Number.isNaN(quantityKg) ? '' : quantityKg}
                      onChange={(e) => setQuantityKg(parseFloat(e.target.value))}
                      className="h-14 pr-10 text-center font-mono text-2xl font-extrabold tabular-nums rounded-xl"
                      required
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-muted-foreground pointer-events-none">
                      kg
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => adjustQty(1)}
                    aria-label="Increase 1 kg"
                    className="w-12 h-14 rounded-xl border border-input bg-card hover:bg-muted inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                {!validQty && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                    Enter weight between 1 kg and 100 kg.
                  </p>
                )}
              </div>

              <div className="sm:col-span-5">
                <div className="flex items-center justify-between mb-1.5">
                  <Label className="mb-0">Unit Price ({settings.currencySymbol}/kg)</Label>
                  {priceEdited && (
                    <button
                      type="button"
                      onClick={() => {
                        setUnitPrice(settings.defaultPricePerKg);
                        setPriceEdited(false);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>
                <Input
                  type="number"
                  min={0.01}
                  step="0.01"
                  value={Number.isNaN(unitPrice) ? '' : unitPrice}
                  onChange={(e) => {
                    setUnitPrice(parseFloat(e.target.value));
                    setPriceEdited(true);
                  }}
                  className="h-14 font-mono text-lg font-bold tabular-nums rounded-xl"
                  required
                />
              </div>
            </div>

            {/* Range Slider */}
            <div>
              <input
                type="range"
                min={1}
                max={100}
                step={0.5}
                value={validQty ? quantityKg : 1}
                onChange={(e) => setQuantityKg(parseFloat(e.target.value))}
                aria-label="Cylinder weight slider"
                className="w-full accent-emerald-600 cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-mono text-muted-foreground mt-1 tabular-nums">
                <span>1 kg</span>
                <span>25 kg</span>
                <span>50 kg</span>
                <span>75 kg</span>
                <span>100 kg</span>
              </div>
            </div>

            {/* Payment Method Selection with Icons */}
            <div>
              <Label>Payment Method</Label>
              <div className="grid grid-cols-3 gap-2.5">
                {(
                  [
                    { id: 'CASH', label: 'Cash', icon: Banknote },
                    { id: 'BANK_TRANSFER', label: 'Bank Transfer', icon: Landmark },
                    { id: 'POS', label: 'POS', icon: CreditCard },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const selected = paymentMethod === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPaymentMethod(id)}
                      className={cn(
                        'h-12 px-2.5 rounded-xl border flex items-center justify-center gap-2 text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap',
                        selected
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:border-emerald-500 dark:text-emerald-200 shadow-soft'
                          : 'border-border bg-card text-foreground hover:bg-muted'
                      )}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {paymentMethod !== 'CASH' && (
                <div className="mt-2.5">
                  <Input
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder={
                      paymentMethod === 'BANK_TRANSFER'
                        ? 'Bank transfer / NIP session ref (optional)'
                        : 'POS terminal auth code (optional)'
                    }
                    className="h-9 text-xs font-mono"
                  />
                </div>
              )}
            </div>

            {/* Optional Customer Name & Phone Number */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <Label>Customer Name (Optional)</Label>
                <div className="relative">
                  <UserIcon className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Walk-in / Customer"
                    className="pl-8"
                  />
                </div>
              </div>
              <div>
                <Label>Phone Number (Optional)</Label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="0803 000 0000"
                    className="pl-8 font-mono tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Real-Time Total Calculation + Prominent Checkout Button */}
            <div className="rounded-xl border border-border bg-muted/40 p-4 space-y-4">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-muted-foreground">
                    Real-Time Total
                  </div>
                  <div className="text-xs font-mono text-muted-foreground mt-0.5 tabular-nums">
                    {validQty ? formatKg(quantityKg) : '0 kg'} ×{' '}
                    {validPrice ? formatCurrency(unitPrice, settings.currencySymbol) : '—'}
                  </div>
                </div>
                <div className="text-3xl font-extrabold font-mono tabular-nums tracking-tight text-foreground">
                  {formatCurrency(totalAmount, settings.currencySymbol)}
                </div>
              </div>

              {insufficientStock && (
                <div className="p-2.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 text-xs text-rose-700 dark:text-rose-300">
                  Requested {formatKg(quantityKg)} exceeds available vessel stock (
                  {formatKg(activeTank!.currentStockKg)}).
                </div>
              )}

              <Button
                type="submit"
                variant="emerald"
                size="tablet"
                disabled={submitting || !validQty || !validPrice || insufficientStock || !activeTank}
                className="w-full h-14 text-base font-bold rounded-xl"
              >
                <Printer className="w-5 h-5" />
                <span>
                  {submitting ? 'Completing Sale...' : 'Print Receipt & Complete Sale'}
                </span>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Column 2: Live Receipt Preview Before Printing (4/12 on xl, 5/12 on lg) */}
        <Card className="lg:col-span-5 xl:col-span-4">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Thermal Receipt Preview</CardTitle>
              <CardDescription>Live 80mm slip preview before printing</CardDescription>
            </div>
            <span className="font-mono text-[11px] font-medium px-2 py-0.5 rounded border border-border bg-muted/60 text-muted-foreground">
              80mm
            </span>
          </CardHeader>
          <CardContent className="flex flex-col items-center justify-center bg-muted/25 py-6">
            <ReceiptPreview
              order={previewOrder}
              docType="RECEIPT"
              settings={settings}
              isDraftPreview
            />
          </CardContent>
        </Card>

        {/* Column 3: Recent Sales List on the Side (3/12 on xl, full width on lg) */}
        <Card className="lg:col-span-12 xl:col-span-3 overflow-hidden">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent Sales</CardTitle>
              <CardDescription>Latest counter receipts</CardDescription>
            </div>
            <span className="text-xs font-mono text-muted-foreground tabular-nums">
              {counterRecent.length}
            </span>
          </CardHeader>

          {counterRecent.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No sales recorded yet. Completed checkouts appear here immediately.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {counterRecent.map((order) => (
                <div
                  key={order.id}
                  className="px-4 py-3 flex items-center justify-between gap-2.5 hover:bg-muted/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
                        {order.receiptNumber}
                      </span>
                      <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatKg(order.quantityKg)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-0.5 truncate">
                      <span className="font-mono font-medium text-foreground/80 tabular-nums">
                        {formatCurrency(order.totalAmount, settings.currencySymbol)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{paymentMethodLabel(order.paymentMethod)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTimeAgo(order.createdAt)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <StatusBadge status={order.status} className="px-2 py-0.5 text-[11px]" />
                    <button
                      type="button"
                      onClick={() => onReprintReceipt(order)}
                      aria-label={`Reprint receipt ${order.receiptNumber}`}
                      title="Reprint Thermal Receipt"
                      className="w-8 h-8 rounded-lg border border-border inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer transition-colors"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </form>
    </div>
  );
}
