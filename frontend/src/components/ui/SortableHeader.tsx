import { ChevronDown, ChevronUp } from 'lucide-react';

export const listThClass = 'px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]';

interface SortableHeaderProps<F extends string> {
  field: F;
  sortField: F;
  sortDirection: 'asc' | 'desc';
  onSort: (field: F) => void;
  children: React.ReactNode;
  className?: string;
}

/** Table header cell that sorts on click and announces the direction. */
export default function SortableHeader<F extends string>({
  field, sortField, sortDirection, onSort, children, className = '',
}: SortableHeaderProps<F>) {
  const active = sortField === field;
  return (
    <th
      className={`${listThClass} ${className}`}
      aria-sort={active ? (sortDirection === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      <button type="button" onClick={() => onSort(field)} className="inline-flex items-center gap-1.5 uppercase tracking-[0.08em] hover:text-slate-800">
        {children}
        {active && (sortDirection === 'asc'
          ? <ChevronUp className="h-4 w-4" aria-hidden="true" />
          : <ChevronDown className="h-4 w-4" aria-hidden="true" />)}
      </button>
    </th>
  );
}
