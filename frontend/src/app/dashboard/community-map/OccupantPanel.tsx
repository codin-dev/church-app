import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronRight, House, LocateFixed, MapPin, X } from 'lucide-react';
import { api } from '@/lib/api';
import { formatted, type AddressRow } from './address-quality/quality';
import type { MapPoint } from './useLiveMap';
import { countFilters, emptyFilters, type MapFilters } from './filters';

interface Occupants {
  latitude: number;
  longitude: number;
  units: { uncertain: boolean; residents: Pick<AddressRow, 'id' | 'full_name' | Extract<keyof AddressRow, `address_${string}`>>[] }[];
}

export default function OccupantPanel({ point, filters, close, onNearby }: { point: MapPoint; filters: MapFilters; close: () => void; onNearby: (id: number) => void }) {
  return (
    <aside className="absolute inset-x-2 bottom-6 max-h-[55%] overflow-auto rounded-2xl border border-line bg-surface shadow-sheet sm:inset-auto sm:left-4 sm:top-4 sm:max-h-[88%] sm:w-80"
      aria-label="Persoane la această poziție" onKeyDown={event => { if (event.key === 'Escape') close(); }}>
      <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-line bg-surface px-4 py-3">
        <h2 className="flex items-center gap-2 font-semibold"><MapPin size={18} className="text-brand-ink"/>
          {point.people === 1 ? 'O persoană' : point.people + ' persoane'} · {point.households === 1 ? 'o gospodărie' : point.households + ' gospodării'}</h2>
        <button autoFocus onClick={close} className="rounded-lg p-2 hover:bg-ground" aria-label="Închide detaliile"><X size={18}/></button>
      </div>
      <OccupantList point={point} filters={filters} onNearby={onNearby}/>
    </aside>
  );
}

export function OccupantList({ point, highlightId, filters = emptyFilters, onNearby }: { point: MapPoint; highlightId?: number; filters?: MapFilters; onNearby?: (id: number) => void }) {
  const [data, setData] = useState<Occupants>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setData(undefined);
    setFailed(false);
    const path = '/community-map/points/' + point.id;
    const request = countFilters(filters) ? api.post<Occupants>(path, filters, true, signal) : api.get<Occupants>(path, signal);
    request.then(({ data }) => {
      if (signal.aborted) return;
      if (!data || data.latitude !== point.latitude || data.longitude !== point.longitude) setFailed(true);
      else setData(data);
    }).catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [point, filters]);

  return failed ? <p role="alert" className="p-4 text-sm">Poziția nu mai este disponibilă. Selectează din nou pe hartă.</p>
        : !data ? <p role="status" className="p-4">Se încarcă…</p>
        : data.units.map(unit => (
          <section key={unit.residents[0].id} className="border-b border-line p-4 last:border-0">
            <h3 className="flex gap-2 break-words text-sm font-semibold"><House size={16} className="mt-0.5 shrink-0 text-ink-muted"/>
              {formatted(unit.residents[0])}</h3>
            {unit.uncertain && <p className="my-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">De verificat · Date incomplete sau poziții diferite la aceeași adresă.</p>}
            {unit.residents.map(person => (
              <div key={person.id} className="mt-2 flex items-center gap-1">
                <Link href={'/dashboard/members/' + person.id} prefetch={false}
                  className={'flex min-w-0 flex-1 items-center justify-between gap-1 rounded-lg px-3 py-2.5 text-sm font-medium text-brand-ink hover:underline ' +
                  (person.id === highlightId ? 'bg-brand-50 ring-1 ring-brand' : 'bg-ground')}>
                  <span className="min-w-0 break-words">{person.full_name}</span><ChevronRight size={16} className="shrink-0"/>
                </Link>
                {onNearby && <button aria-label={'Membri în apropiere de ' + person.full_name}
                  title="Vezi membrii din apropiere" onClick={() => onNearby(person.id)}
                  className="min-h-10 rounded-lg px-3 text-brand-ink hover:bg-ground"><LocateFixed size={16}/></button>}
              </div>
            ))}
          </section>
        ));
}
