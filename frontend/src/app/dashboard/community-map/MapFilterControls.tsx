import type { ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { countFilters, emptyFilters, type FilterOptions, type MapFilters } from './filters';

const ageRanges = [
  { label: '0–17 ani', minAge: 0, maxAge: 17 },
  { label: '18–29 ani', minAge: 18, maxAge: 29 },
  { label: '30–44 ani', minAge: 30, maxAge: 44 },
  { label: '45–64 ani', minAge: 45, maxAge: 64 },
  { label: '65+ ani', minAge: 65 },
];

const controlStyle = 'min-h-10 rounded-lg border border-line-strong bg-ground px-2.5 text-sm text-ink';

function Field({ label, value, change, children }: {
  label: string;
  value: string;
  change: (value: string) => void;
  children: ReactNode;
}) {
  return <label className="grid min-w-0 gap-1">
    <span className="text-sm font-medium">{label}</span>
    <select value={value} onChange={event => change(event.target.value)} className={controlStyle}>
      <option value="">Toate</option>
      {children}
    </select>
  </label>;
}

export default function MapFilterControls({ id, open, filters, options, onChange }: {
  id: string;
  open: boolean;
  filters: MapFilters;
  options?: FilterOptions;
  onChange: (filters: MapFilters) => void;
}) {
  return <div id={id} hidden={!open} className="border-b border-line px-3 py-3 sm:px-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Field label="Vârstă" value={filters.minAge?.toString() ?? ''} change={value => {
          const range = ageRanges.find(item => String(item.minAge) === value);
          onChange({ ...filters, minAge: range?.minAge, maxAge: range?.maxAge });
        }}>
          {ageRanges.map(range => <option key={range.minAge} value={range.minAge}>{range.label}</option>)}
        </Field>
        <Field label="Gen" value={filters.gender ?? ''} change={value =>
          onChange({ ...filters, gender: value === 'F' || value === 'M' ? value : undefined })}>
          <option value="F">Feminin</option>
          <option value="M">Masculin</option>
        </Field>
        <Field label="Apartenență" value={filters.membership ?? ''} change={value =>
          onChange({ ...filters, membership: value === 'registered' || value === 'adherent' ? value : undefined })}>
          <option value="registered">Membru înregistrat</option>
          <option value="adherent">Aparținător</option>
        </Field>
        <Field label="Localitate" value={filters.locality ?? ''} change={value =>
          onChange({ ...filters, locality: value || undefined })}>
          {filters.locality && !options?.localities.includes(filters.locality)
            && <option value={filters.locality}>{filters.locality}</option>}
          {options?.localities.map(city => <option key={city} value={city}>{city}</option>)}
        </Field>
        <Field label="Etichetă" value={filters.tagId?.toString() ?? ''} change={value =>
          onChange({ ...filters, tagId: value ? Number(value) : undefined })}>
          {filters.tagId && !options?.tags.some(tag => tag.id === filters.tagId)
            && <option value={filters.tagId}>Etichetă indisponibilă</option>}
          {options?.tags.map(tag => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
        </Field>
      </div>
      {countFilters(filters) > 0 && <button onClick={() => onChange(emptyFilters)}
        className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-medium hover:bg-ground">
        <RotateCcw size={15}/> Resetează filtrele
      </button>}
  </div>;
}
