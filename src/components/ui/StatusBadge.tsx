import { CheckCircle2, Clock, Flame, XCircle } from 'lucide-react';
import type { OrderStatus } from '../../types';
import { cn, orderStatusLabel } from '../../lib/utils';

export function StatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const styles: Record<OrderStatus, string> = {
    PENDING_FILL:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
    IN_PROGRESS:
      'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/70',
    COMPLETED:
      'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
    CANCELLED:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
  };

  const Icon =
    status === 'PENDING_FILL'
      ? Clock
      : status === 'IN_PROGRESS'
      ? Flame
      : status === 'COMPLETED'
      ? CheckCircle2
      : XCircle;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap shrink-0',
        styles[status],
        className
      )}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{orderStatusLabel(status)}</span>
    </span>
  );
}
