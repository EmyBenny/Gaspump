import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Input } from './Input';

export interface DataTableColumn<T> {
  id: string;
  header: string;
  align?: 'left' | 'right';
  sortValue?: (row: T) => string | number;
  cell: (row: T) => ReactNode;
  className?: string;
}

interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  rowKey: (row: T) => string | number;
  title?: string;
  description?: string;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  toolbarRight?: ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  loading?: boolean;
}

export function DataTable<T>({
  data,
  columns,
  rowKey,
  title,
  description,
  searchPlaceholder = 'Search records...',
  searchValue,
  onSearchChange,
  toolbarRight,
  emptyTitle = 'No matching records',
  emptyDescription = 'Adjust your search query or filters to view results.',
  loading = false,
}: DataTableProps<T>) {
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const sortedData = useMemo(() => {
    if (!sortCol) return data;
    const col = columns.find((c) => c.id === sortCol);
    if (!col?.sortValue) return data;
    const getter = col.sortValue;
    return [...data].sort((a, b) => {
      const av = getter(a);
      const bv = getter(b);
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [data, columns, sortCol, sortDir]);

  function toggleSort(colId: string) {
    if (sortCol === colId) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(colId);
      setSortDir('asc');
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card text-card-foreground shadow-soft overflow-hidden">
      {(title || onSearchChange || toolbarRight) && (
        <div className="px-5 py-4 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {title && (
            <div>
              <h3 className="text-sm font-semibold text-card-foreground">{title}</h3>
              {description && (
                <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">{description}</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            {onSearchChange && (
              <div className="relative w-56">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={searchValue ?? ''}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="pl-8 h-9 text-xs"
                />
              </div>
            )}
            {toolbarRight}
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-border bg-muted/50 text-muted-foreground">
              {columns.map((col) => {
                const sortable = Boolean(col.sortValue);
                const isSorted = sortCol === col.id;
                return (
                  <th
                    key={col.id}
                    className={cn(
                      'py-2.5 px-4 font-medium whitespace-nowrap',
                      col.align === 'right' ? 'text-right' : 'text-left',
                      col.className
                    )}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.id)}
                        className={cn(
                          'inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer',
                          col.align === 'right' && 'flex-row-reverse'
                        )}
                      >
                        <span>{col.header}</span>
                        {isSorted ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="w-3 h-3" />
                          ) : (
                            <ArrowDown className="w-3 h-3" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-50" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-border">
            {loading ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <tr key={idx} className="h-11">
                  {columns.map((col) => (
                    <td key={col.id} className="py-2.5 px-4">
                      <div className="h-3.5 w-24 rounded bg-muted animate-pulse" />
                    </td>
                  ))}
                </tr>
              ))
            ) : sortedData.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-12 px-4 text-center">
                  <div className="text-sm font-medium text-foreground">{emptyTitle}</div>
                  <div className="text-xs text-muted-foreground mt-1">{emptyDescription}</div>
                </td>
              </tr>
            ) : (
              sortedData.map((row) => (
                <tr
                  key={rowKey(row)}
                  className="h-11 hover:bg-muted/40 transition-colors"
                >
                  {columns.map((col) => (
                    <td
                      key={col.id}
                      className={cn(
                        'py-2 px-4',
                        col.align === 'right' && 'text-right',
                        col.className
                      )}
                    >
                      {col.cell(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
