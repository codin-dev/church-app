import { Lock } from 'lucide-react';
import type { RegistryYearDto } from '@/lib/api/registry';

interface RegistryYearPickerProps {
  years: RegistryYearDto[];
  selectedYear: number | null;
  onSelect: (year: number) => void;
}

/** One button per year: the current one, closed ones with a lock, past open ones marked "De închis". */
export default function RegistryYearPicker({ years, selectedYear, onSelect }: RegistryYearPickerProps) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Anul registrului">
      {years.map(y => {
        const selected = y.year === selectedYear;
        const pastOpen = !y.isCurrent && !y.closedAt;
        return (
          <button
            key={y.year}
            type="button"
            onClick={() => onSelect(y.year)}
            aria-pressed={selected}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-4 text-base font-semibold transition ${
              selected ? 'border-brand bg-brand-50 text-brand-ink' : 'border-line-strong bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            {y.closedAt && <Lock className="h-4 w-4" aria-hidden="true" />}
            {y.isCurrent ? `${y.year} · curent` : y.year}
            {pastOpen && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">De închis</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
