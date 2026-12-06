import type { PlantSettings, SaleOrder } from '../../types';
import {
  cn,
  formatCurrency,
  formatDateTime,
  formatKg,
  paymentMethodLabel,
} from '../../lib/utils';

export type PrintDocumentType = 'RECEIPT' | 'CONFIRMATION_SLIP';

interface ReceiptPreviewProps {
  order: SaleOrder;
  docType: PrintDocumentType;
  settings: PlantSettings;
  isDraftPreview?: boolean;
  id?: string;
  className?: string;
}

export function ReceiptPreview({
  order,
  docType,
  settings,
  isDraftPreview = false,
  id,
  className,
}: ReceiptPreviewProps) {
  const isConfirmation = docType === 'CONFIRMATION_SLIP';

  return (
    <div
      id={id}
      className={cn(
        'w-full max-w-[320px] bg-white text-slate-950 border border-slate-200 rounded-lg p-5 font-mono text-xs leading-relaxed shadow-soft',
        className
      )}
    >
      <div className="text-center border-b border-dashed border-slate-300 pb-3 mb-3">
        <div className="text-sm font-bold tracking-tight uppercase">
          {settings.plantName}
        </div>
        <div className="text-[11px] text-slate-600 mt-0.5">{settings.plantAddress}</div>
        <div className="text-[11px] text-slate-600">{settings.plantPhone}</div>
        <div className="mt-2 inline-block px-2 py-0.5 border border-slate-900 font-bold text-[11px] tracking-wider uppercase">
          {isConfirmation
            ? 'LPG FILL CONFIRMATION SLIP'
            : isDraftPreview
            ? 'RECEIPT PREVIEW'
            : 'CASHIER TAX RECEIPT'}
        </div>
      </div>

      <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-3 mb-3">
        <div className="flex justify-between gap-2">
          <span className="text-slate-600">RECEIPT NO:</span>
          <span className="font-bold tabular-nums">{order.receiptNumber}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-600">ISSUED:</span>
          <span className="tabular-nums">{formatDateTime(order.createdAt)}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-600">CASHIER:</span>
          <span className="truncate max-w-[170px] text-right">{order.cashierName}</span>
        </div>
        {order.customerName && (
          <div className="flex justify-between gap-2">
            <span className="text-slate-600">CUSTOMER:</span>
            <span className="truncate max-w-[170px] text-right">{order.customerName}</span>
          </div>
        )}
        {order.customerPhone && (
          <div className="flex justify-between gap-2">
            <span className="text-slate-600">PHONE:</span>
            <span className="tabular-nums truncate max-w-[170px] text-right">
              {order.customerPhone}
            </span>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <span className="text-slate-600">VESSEL:</span>
          <span className="truncate max-w-[170px] text-right">{order.tankName}</span>
        </div>
      </div>

      {/* Line Item */}
      <div className="border-b border-dashed border-slate-300 pb-3 mb-3">
        <div className="flex justify-between font-bold">
          <span>COOKING GAS (LPG)</span>
          <span className="tabular-nums">{formatKg(order.quantityKg)}</span>
        </div>
        <div className="flex justify-between text-[11px] text-slate-600 mt-1">
          <span>
            {formatKg(order.quantityKg)} × {formatCurrency(order.unitPrice, settings.currencySymbol)}
          </span>
          <span className="font-bold text-slate-950 tabular-nums">
            {formatCurrency(order.totalAmount, settings.currencySymbol)}
          </span>
        </div>
        {order.cylinderNote && (
          <div className="text-[11px] text-slate-600 mt-1">NOTE: {order.cylinderNote}</div>
        )}
      </div>

      {/* Payment & Total */}
      <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-3 mb-3">
        <div className="flex justify-between text-sm font-bold">
          <span>{isDraftPreview ? 'TOTAL DUE' : 'TOTAL PAID'}</span>
          <span className="tabular-nums">
            {formatCurrency(order.totalAmount, settings.currencySymbol)}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-600">PAYMENT:</span>
          <span className="font-semibold">{paymentMethodLabel(order.paymentMethod)}</span>
        </div>
        {order.paymentReference && (
          <div className="flex justify-between">
            <span className="text-slate-600">REF:</span>
            <span className="tabular-nums">{order.paymentReference}</span>
          </div>
        )}
      </div>

      {/* Fill Verification */}
      <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-3 mb-3">
        <div className="flex justify-between">
          <span className="text-slate-600">FILL STATUS:</span>
          <span className="font-bold uppercase">
            {order.status === 'COMPLETED'
              ? 'COMPLETED & VERIFIED'
              : order.status === 'IN_PROGRESS'
              ? 'FILLING IN PROGRESS'
              : order.status === 'CANCELLED'
              ? 'CANCELLED'
              : 'PENDING FILL'}
          </span>
        </div>
        {order.attendantName && (
          <div className="flex justify-between">
            <span className="text-slate-600">ATTENDANT:</span>
            <span>{order.attendantName}</span>
          </div>
        )}
        {order.completedAt && (
          <div className="flex justify-between">
            <span className="text-slate-600">FILLED AT:</span>
            <span className="tabular-nums">{formatDateTime(order.completedAt)}</span>
          </div>
        )}
      </div>

      {/* Barcode Strip */}
      <div className="text-center pt-1">
        <div
          className="mx-auto flex items-center justify-center gap-[2px] h-8 mb-1.5"
          aria-hidden="true"
        >
          {order.receiptNumber.split('').map((ch, idx) => {
            const code = ch.charCodeAt(0);
            const w = (code % 3) + 1;
            return (
              <span
                key={`${ch}-${idx}`}
                className="inline-block bg-slate-950 h-full"
                style={{ width: `${w}px`, marginRight: idx % 2 === 0 ? '2px' : '1px' }}
              />
            );
          })}
        </div>
        <div className="text-[11px] font-bold tracking-widest tabular-nums">
          *{order.receiptNumber}*
        </div>
        <div className="text-[10px] text-slate-600 mt-1.5">
          {isConfirmation
            ? 'Cylinder weighed and sealed. Thank you for choosing safety.'
            : 'Present this receipt to the Gas Attendant at the filling bay.'}
        </div>
      </div>
    </div>
  );
}
