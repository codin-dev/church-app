import type { YearSelection } from '@/hooks/useYearFilter';

interface YearPickerProps {
  years: number[];
  currentYear: number;
  selectedYear: YearSelection;
  onSelect: (year: YearSelection) => void;
  allowAll?: boolean;
}

/** One button per year, the current one marked "curent" — same look as the registry year picker. */
export default function YearPicker({ years, currentYear, selectedYear, onSelect, allowAll = false }: YearPickerProps) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Anul">
      {(allowAll ? ['all' as const, ...years] : years).map(year => {
        const selected = year === selectedYear;
        return (
          <button
            key={year}
            type="button"
            onClick={() => onSelect(year)}
            aria-pressed={selected}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-4 text-base font-semibold transition ${
              selected ? 'choice-selected text-brand-ink' : 'border-line-strong bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            {year === 'all' ? 'Toți anii' : year === currentYear ? `${year} · curent` : year}
          </button>
        );
      })}
    </div>
  );
}
