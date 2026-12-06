import { Printer } from 'lucide-react';
import type { PlantSettings, SaleOrder } from '../../types';
import { Button } from './Button';
import { Modal } from './Modal';
import { ReceiptPreview, type PrintDocumentType } from './ReceiptPreview';

export type { PrintDocumentType };

interface ThermalPrintModalProps {
  order: SaleOrder | null;
  docType: PrintDocumentType;
  settings: PlantSettings;
  onClose: () => void;
}

export function ThermalPrintModal({
  order,
  docType,
  settings,
  onClose,
}: ThermalPrintModalProps) {
  if (!order) return null;

  const isConfirmation = docType === 'CONFIRMATION_SLIP';

  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      title={isConfirmation ? 'Fill Confirmation Slip' : 'Thermal Sales Receipt'}
      subtitle={`${order.receiptNumber} · Ready for 80mm thermal printer`}
      maxWidthClass="max-w-md"
    >
      <div className="flex flex-col items-center gap-5">
        <ReceiptPreview
          id="thermal-print-area"
          order={order}
          docType={docType}
          settings={settings}
        />

        <div className="flex items-center justify-end gap-3 w-full">
          <Button variant="outline" onClick={onClose} className="flex-1">
            Close
          </Button>
          <Button
            variant="emerald"
            onClick={() => window.print()}
            className="flex-1"
          >
            <Printer className="w-4 h-4" />
            <span>{isConfirmation ? 'Print Confirmation Slip' : 'Print Thermal Receipt'}</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
