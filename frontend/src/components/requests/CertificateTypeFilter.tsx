import { CERTIFICATE_TYPES } from '@/components/requests/RequestsList';

export const ALL_CERTIFICATE_TYPES = 'all';

interface CertificateTypeFilterProps {
  value: string;
  onChange: (value: string) => void;
  /** How many requests of each type the other filters leave, shown next to each option */
  counts: Record<string, number>;
  total: number;
}

/** Dropdown for the certificate type; "Toate tipurile" by default. */
export default function CertificateTypeFilter({ value, onChange, counts, total }: CertificateTypeFilterProps) {
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
      <label htmlFor="certificate-type-filter" className="text-base font-semibold text-slate-800">
        Tipul adeverinței
      </label>
      <select
        id="certificate-type-filter"
        value={value}
        onChange={event => onChange(event.target.value)}
        className={`min-h-12 w-full rounded-xl border px-4 text-base focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus/20 sm:w-auto ${
          value === ALL_CERTIFICATE_TYPES ? 'border-line-strong bg-white text-slate-800' : 'border-brand bg-brand-50 font-semibold text-brand-ink'
        }`}
      >
        <option value={ALL_CERTIFICATE_TYPES}>Toate tipurile ({total})</option>
        {Object.entries(CERTIFICATE_TYPES).map(([type, label]) => (
          <option key={type} value={type}>
            {label} ({counts[type] ?? 0})
          </option>
        ))}
      </select>
    </div>
  );
}
