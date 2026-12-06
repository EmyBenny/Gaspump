import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Database,
  Plus,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  PlantSettings,
  StockLedgerEntry,
  StockMovementType,
  StorageTank,
  UserRole,
} from '../types';
import { api } from '../lib/api';
import { formatFirebaseUiError } from '../lib/firestoreErrors';
import { cn, formatDateTime, formatKg } from '../lib/utils';
import { Button } from './ui/Button';
import { DataTable, type DataTableColumn } from './ui/DataTable';
import { Input } from './ui/Input';
import { Modal } from './ui/Modal';

interface InventoryViewProps {
  tanks: StorageTank[];
  ledger: StockLedgerEntry[];
  settings: PlantSettings;
  userRole: UserRole;
  onRefresh: () => Promise<void>;
}

export function InventoryView({
  tanks,
  ledger,
  settings,
  userRole,
  onRefresh,
}: InventoryViewProps) {
  const isAdmin = userRole === 'ADMIN';
  const [filterType, setFilterType] = useState<'ALL' | StockMovementType>('ALL');

  // Stock modal state
  const [stockModalTank, setStockModalTank] = useState<StorageTank | null>(null);
  const [movementMode, setMovementMode] = useState<'RESTOCK' | 'ADJUSTMENT'>('RESTOCK');
  const [deltaKg, setDeltaKg] = useState('');
  const [refCode, setRefCode] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Add tank modal state
  const [showAddTank, setShowAddTank] = useState(false);
  const [tankName, setTankName] = useState('');
  const [tankCap, setTankCap] = useState('10000');
  const [tankStock, setTankStock] = useState('0');
  const [tankThreshold, setTankThreshold] = useState('1000');

  const totalStock = tanks.reduce((acc, t) => acc + t.currentStockKg, 0);
  const totalCapacity = tanks.reduce((acc, t) => acc + t.capacityKg, 0);
  const totalPct = totalCapacity > 0 ? (totalStock / totalCapacity) * 100 : 0;

  const filteredLedger =
    filterType === 'ALL' ? ledger : ledger.filter((entry) => entry.movementType === filterType);

  async function handleActivateTank(tankId: string) {
    try {
      await api.activateTank(settings.companyId, tankId);
      await onRefresh();
    } catch {
      // Handled by real-time listener / parent state
    }
  }

  function openStockModal(tank: StorageTank, mode: 'RESTOCK' | 'ADJUSTMENT') {
    setStockModalTank(tank);
    setMovementMode(mode);
    setDeltaKg('');
    setRefCode('');
    setNotes('');
    setModalError(null);
  }

  async function handleStockSubmit(e: FormEvent) {
    e.preventDefault();
    if (!stockModalTank) return;
    const qty = Number(deltaKg);
    if (!Number.isFinite(qty) || qty === 0) {
      setModalError('Enter a valid non-zero quantity in kg.');
      return;
    }

    setSubmitting(true);
    setModalError(null);
    try {
      await api.adjustTankStock(settings.companyId, stockModalTank.id, {
        movementType: movementMode,
        quantityDeltaKg: qty,
        referenceCode: refCode.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setStockModalTank(null);
      await onRefresh();
    } catch (err) {
      setModalError(formatFirebaseUiError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddTank(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setModalError(null);
    try {
      await api.createTank(settings.companyId, {
        name: tankName,
        capacityKg: Number(tankCap),
        currentStockKg: Number(tankStock),
        lowStockThresholdKg: Number(tankThreshold),
      });
      setShowAddTank(false);
      setTankName('');
      setTankCap('10000');
      setTankStock('0');
      await onRefresh();
    } catch (err) {
      setModalError(formatFirebaseUiError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Plant-Wide Bulk LPG Reserve
          </div>
          <div className="flex items-baseline gap-3 mt-1">
            <span className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-50">
              {formatKg(totalStock)}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              of {formatKg(totalCapacity)} total storage ({totalPct.toFixed(1)}%)
            </span>
          </div>
        </div>

        {isAdmin && (
          <Button
            variant="primary"
            onClick={() => {
              setModalError(null);
              setShowAddTank(true);
            }}
          >
            <Plus className="w-4 h-4" />
            <span>Add Storage Vessel</span>
          </Button>
        )}
      </div>

      {/* Bulk Storage Tanks Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {tanks.map((tank) => {
          const pct = Math.min(100, Math.max(0, (tank.currentStockKg / tank.capacityKg) * 100));
          const thresholdPct = Math.min(
            100,
            Math.max(0, (tank.lowStockThresholdKg / tank.capacityKg) * 100)
          );
          const isLow = tank.currentStockKg <= tank.lowStockThresholdKg;

          return (
            <div
              key={tank.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Database className="w-4 h-4 text-slate-500 shrink-0" />
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 truncate">
                      {tank.name}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1">
                    <span>Capacity {formatKg(tank.capacityKg)}</span>
                    <span aria-hidden="true">·</span>
                    <span>Alert below {formatKg(tank.lowStockThresholdKg)}</span>
                  </div>
                </div>

                {tank.isActiveDispensing ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300 whitespace-nowrap shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Active Dispensing</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 whitespace-nowrap shrink-0">
                    Standby Reserve
                  </span>
                )}
              </div>

              {/* Tank Gauge */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                    {formatKg(tank.currentStockKg)}
                  </span>
                  <span
                    className={cn(
                      'text-xs font-mono font-semibold tabular-nums',
                      isLow
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    )}
                  >
                    {pct.toFixed(1)}% full
                  </span>
                </div>

                <div className="relative h-4 w-full rounded-md bg-slate-100 dark:bg-slate-800 overflow-hidden border border-slate-200 dark:border-slate-700">
                  <div
                    className={cn(
                      'h-full transition-all duration-300',
                      isLow ? 'bg-amber-500' : 'bg-emerald-600 dark:bg-emerald-500'
                    )}
                    style={{ width: `${pct}%` }}
                  />
                  {/* Threshold marker */}
                  <div
                    title={`Low-stock threshold (${formatKg(tank.lowStockThresholdKg)})`}
                    className="absolute top-0 bottom-0 w-0.5 bg-slate-900/50 dark:bg-white/60"
                    style={{ left: `${thresholdPct}%` }}
                  />
                </div>

                {isLow && (
                  <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Stock below threshold. Schedule bulk tanker delivery.</span>
                  </div>
                )}
              </div>

              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <Button
                    variant="emerald"
                    size="sm"
                    onClick={() => openStockModal(tank, 'RESTOCK')}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Record Delivery</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openStockModal(tank, 'ADJUSTMENT')}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Calibrate</span>
                  </Button>
                  {!tank.isActiveDispensing && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleActivateTank(tank.id)}
                      className="ml-auto"
                    >
                      Set Active Vessel
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Stock Movement Ledger DataTable */}
      <DataTable
        data={filteredLedger}
        rowKey={(entry) => entry.id}
        title="Bulk Stock Movement Ledger"
        description="Immutable audit trail of every sale deduction, tanker restock, and calibration."
        toolbarRight={
          <div className="flex items-center gap-1 p-1 bg-muted rounded-lg">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'SALE_DEDUCTION', label: 'Sales' },
                { id: 'RESTOCK', label: 'Restocks' },
                { id: 'ADJUSTMENT', label: 'Calibrations' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={cn(
                  'px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap',
                  filterType === tab.id
                    ? 'bg-card text-foreground shadow-soft'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        }
        columns={
          [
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
                      positive
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-foreground'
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
              id: 'operator',
              header: 'Operator',
              cell: (e) => (
                <span className="text-muted-foreground whitespace-nowrap">
                  {e.operatorName ?? 'System'}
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
                      positive
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-foreground'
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
          ] satisfies DataTableColumn<StockLedgerEntry>[]
        }
      />

      {/* Restock / Calibration Modal */}
      <Modal
        open={Boolean(stockModalTank)}
        onClose={() => setStockModalTank(null)}
        title={
          movementMode === 'RESTOCK' ? 'Record Bulk LPG Delivery' : 'Calibrate Vessel Reading'
        }
        subtitle={
          stockModalTank
            ? `${stockModalTank.name} · Current stock ${formatKg(stockModalTank.currentStockKg)}`
            : undefined
        }
      >
        <form onSubmit={handleStockSubmit} className="space-y-4">
          {modalError && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
              {modalError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {movementMode === 'RESTOCK'
                ? 'Delivered Volume (kg)'
                : 'Adjustment Delta (kg, positive or negative)'}
            </label>
            <Input
              type="number"
              step="0.1"
              min={movementMode === 'RESTOCK' ? 1 : undefined}
              value={deltaKg}
              onChange={(e) => setDeltaKg(e.target.value)}
              placeholder={movementMode === 'RESTOCK' ? 'e.g. 5000' : 'e.g. -25 or +15'}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Waybill / Reference Number
            </label>
            <Input
              value={refCode}
              onChange={(e) => setRefCode(e.target.value)}
              placeholder="e.g. WB-2026-884"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Notes
            </label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Tanker plate, supplier, or dip-gauge reason"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setStockModalTank(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="emerald" disabled={submitting}>
              {submitting ? 'Saving...' : 'Confirm Stock Update'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Storage Tank Modal */}
      <Modal
        open={showAddTank}
        onClose={() => setShowAddTank(false)}
        title="Commission New Storage Vessel"
        subtitle="Add a new bulk LPG storage tank to the plant inventory"
      >
        <form onSubmit={handleAddTank} className="space-y-4">
          {modalError && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
              {modalError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Vessel Name
            </label>
            <Input
              value={tankName}
              onChange={(e) => setTankName(e.target.value)}
              placeholder="e.g. Auxiliary Bullet C (20T)"
              required
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Capacity (kg)
              </label>
              <Input
                type="number"
                min={100}
                value={tankCap}
                onChange={(e) => setTankCap(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Opening Stock (kg)
              </label>
              <Input
                type="number"
                min={0}
                value={tankStock}
                onChange={(e) => setTankStock(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Low Alert (kg)
              </label>
              <Input
                type="number"
                min={0}
                value={tankThreshold}
                onChange={(e) => setTankThreshold(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setShowAddTank(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="emerald" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Vessel'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
