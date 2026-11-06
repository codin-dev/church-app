'use client';

import { useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';

/** Shared look for selects and inputs inside list filters. */
export const listFieldClass =
  'w-full px-4 py-3 min-h-12 border border-slate-300 rounded-xl bg-white focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none';

interface ListToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  searchLabel: string;
  /** How many filters differ from their defaults — shown on the "Filtre" button */
  activeFilters: number;
  onReset?: () => void;
  /** Filter fields; on phones they fold behind the "Filtre" button */
  children?: React.ReactNode;
}

/** Search box + filters. Phones see search and a "Filtre" button; wider screens see everything. */
export default function ListToolbar({
  search, onSearchChange, searchPlaceholder, searchLabel, activeFilters, onReset, children,
}: ListToolbarProps) {
  const [open, setOpen] = useState(false);
  const canReset = !!onReset && (activeFilters > 0 || search !== '');

  return (
    <div className="mb-4 sm:mb-6">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            aria-label={searchLabel}
            placeholder={searchPlaceholder}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className={`${listFieldClass} pl-11`}
          />
        </div>
        {children && (
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            className="flex min-h-12 shrink-0 items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 sm:hidden"
          >
            <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
            Filtre
            {activeFilters > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-xs text-white">{activeFilters}</span>
            )}
          </button>
        )}
      </div>

      {(children || canReset) && (
        <div className={`${open ? 'grid' : 'hidden'} mt-4 grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:items-end sm:gap-4`}>
          {children}
          {canReset && (
            <button
              type="button"
              onClick={onReset}
              className="w-full min-h-12 px-4 py-2 bg-surface border border-line-strong text-slate-800 rounded-xl hover:bg-slate-50 transition text-sm font-medium sm:w-auto"
            >
              Resetează filtrele
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface ListFilterSelectProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}

/** Labelled select used inside ListToolbar. */
export function ListFilterSelect({ id, label, value, onChange, children }: ListFilterSelectProps) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-slate-800 mb-2">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={listFieldClass}>
        {children}
      </select>
    </div>
  );
}
