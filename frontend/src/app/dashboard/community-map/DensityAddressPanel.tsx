import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ChevronRight, House, X } from 'lucide-react';
import { api } from '@/lib/api';
import { formatted, type AddressRow } from './address-quality/quality';
import type { CellPosition } from './density';
import type { MapFilters } from './filters';
import type { Directory } from './useLiveMap';

type Resident = Pick<AddressRow, 'id' | 'full_name' | Extract<keyof AddressRow, `address_${string}`>>;
type Unit = { uncertain: boolean; residents: Resident[] };

export default function DensityAddressPanel({ cell, directory, filters, close }: {
  cell: CellPosition;
  directory: Directory;
  filters: MapFilters;
  close: () => void;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const [result, setResult] = useState<{ directory: Directory; units?: Unit[] }>();
  const [visible, setVisible] = useState(20);

  useEffect(() => { closeButton.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api.post<Unit[]>('/community-map/density/addresses', { ...filters, ...cell }, true,
      AbortSignal.any([signal, AbortSignal.timeout(10000)]))
      .then(({ data }) => { if (!signal.aborted) setResult({ directory, units: data }); })
      .catch(() => { if (!signal.aborted) setResult({ directory }); });
    return () => controller.abort();
  }, [cell, directory, filters]);

  const current = result?.directory === directory ? result : undefined;
  const units = current?.units;
  const people = units?.reduce((total, unit) => total + unit.residents.length, 0);

  return <aside aria-label="Adrese în această zonă"
    onKeyDown={event => { if (event.key === 'Escape') close(); }}
    className="absolute inset-x-2 bottom-6 z-[1] max-h-[58%] overflow-auto rounded-2xl border border-line bg-surface shadow-sheet sm:inset-auto sm:left-4 sm:top-4 sm:max-h-[88%] sm:w-80">
    <div className="sticky top-0 flex items-start justify-between gap-2 border-b border-line bg-surface p-4">
      <div>
        <h2 className="font-semibold">Adrese în această zonă</h2>
        {!!units?.length && <p className="mt-1 text-sm text-ink-soft">
          {people === 1 ? 'O persoană' : people + ' persoane'} · {units.length === 1 ? 'o gospodărie' : units.length + ' gospodării'}
        </p>}
      </div>
      <button ref={closeButton} onClick={close} className="-mr-1 rounded-lg p-2 hover:bg-ground" aria-label="Închide adresele zonei"><X size={18}/></button>
    </div>
    {!current ? <p role="status" className="p-4 text-sm">Se încarcă adresele…</p>
      : !units ? <p role="alert" className="p-4 text-sm">Adresele nu au putut fi încărcate. Selectează din nou zona.</p>
      : !units.length ? <p className="p-4 text-sm">Nicio adresă disponibilă în această zonă.</p>
      : <ul className="divide-y divide-line">
        {units.slice(0, visible).map(unit => (
          <li key={unit.residents[0].id} className="p-4">
            <h3 className="flex items-start gap-2 break-words text-sm font-semibold">
              <House size={16} className="mt-0.5 shrink-0 text-ink-muted"/>{formatted(unit.residents[0])}
            </h3>
            {unit.uncertain && <p className="mt-1 text-xs text-ink-soft">Adresă de verificat</p>}
            {unit.residents.map(person => <Link key={person.id} href={'/dashboard/members/' + person.id} prefetch={false}
              className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-ground px-3 py-2 text-sm font-medium text-brand-ink hover:underline">
              {person.full_name}<ChevronRight size={16} className="shrink-0"/>
            </Link>)}
          </li>
        ))}
      </ul>}
    {units && units.length > visible && <button className="m-4 text-sm font-semibold text-brand-ink hover:underline"
      onClick={() => setVisible(value => value + 20)}>Afișează mai multe gospodării</button>}
  </aside>;
}
