import { Download, Plus, Search } from 'lucide-react';
import { listFieldClass } from '@/components/ui/ListToolbar';
import { primaryButtonClass, secondaryButtonClass } from '@/components/ui/ListPageHeader';
import type { RegistryFilter } from '@/hooks/useRegistry';

interface RegistryToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  filter: RegistryFilter;
  onFilterChange: (value: RegistryFilter) => void;
  /** Hidden without the right or on a closed year. */
  onTakeNumber: (() => void) | null;
  onDownloadPdf: () => void;
  downloading: boolean;
}

/** „Cere un număr” (the page's only accent button), search, filter and the PDF download. */
export default function RegistryToolbar({
  search, onSearchChange, filter, onFilterChange, onTakeNumber, onDownloadPdf, downloading,
}: RegistryToolbarProps) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      {onTakeNumber && (
        <button type="button" onClick={onTakeNumber} className={`${primaryButtonClass} w-full text-lg sm:w-auto`}>
          <Plus className="h-5 w-5" aria-hidden="true" />
          Cere un număr
        </button>
      )}
      <div className="relative min-w-0 flex-[1_1_14rem]">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          type="search"
          aria-label="Caută în registru"
          placeholder="Caută după nume, motiv sau număr"
          value={search}
          onChange={e => onSearchChange(e.target.value)}
          className={`${listFieldClass} pl-11`}
        />
      </div>
      <div className="flex min-w-0 flex-[1_1_9rem] items-center gap-2 sm:flex-none">
        <label htmlFor="registry-filter" className="text-sm font-semibold text-slate-800">Arată</label>
        <select
          id="registry-filter"
          value={filter}
          onChange={e => onFilterChange(e.target.value as RegistryFilter)}
          className={`${listFieldClass} sm:w-40`}
        >
          <option value="all">Toate</option>
          <option value="in">Intrări</option>
          <option value="out">Ieșiri</option>
          <option value="cancelled">Anulate</option>
        </select>
      </div>
      <button type="button" onClick={onDownloadPdf} disabled={downloading} className={`${secondaryButtonClass} flex-[1_1_9rem] sm:flex-none`}>
        <Download className="h-5 w-5" aria-hidden="true" />
        Descarcă PDF
      </button>
    </div>
  );
}
