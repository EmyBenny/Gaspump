import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Card } from './Card';

export interface MetricCardProps {
  label: string;
  value: string;
  subtext?: string;
  icon?: LucideIcon;
  tone?: 'default' | 'emerald' | 'amber' | 'rose';
  className?: string;
}

export function MetricCard({
  label,
  value,
  subtext,
  icon: Icon,
  tone = 'default',
  className,
}: MetricCardProps) {
  const valueTone: Record<NonNullable<MetricCardProps['tone']>, string> = {
    default: 'text-foreground',
    emerald: 'text-emerald-700 dark:text-emerald-400',
    amber: 'text-amber-600 dark:text-amber-400',
    rose: 'text-rose-600 dark:text-rose-400',
  };

  const iconTone: Record<NonNullable<MetricCardProps['tone']>, string> = {
    default: 'bg-secondary text-foreground border-border',
    emerald:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
    amber:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
    rose: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
  };

  return (
    <Card className={cn('p-5 flex flex-col justify-between gap-3', className)}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        {Icon && (
          <div
            className={cn(
              'w-8 h-8 rounded-lg border flex items-center justify-center shrink-0',
              iconTone[tone]
            )}
          >
            <Icon className="w-4 h-4" aria-hidden="true" />
          </div>
        )}
      </div>

      <div>
        <div
          className={cn(
            'text-2xl font-extrabold font-mono tabular-nums tracking-tight',
            valueTone[tone]
          )}
        >
          {value}
        </div>
        {subtext && (
          <div className="text-xs text-muted-foreground mt-1 tabular-nums">{subtext}</div>
        )}
      </div>
    </Card>
  );
}
