import Link from 'next/link';
import { useState } from 'react';
import { ChevronRight, MapPin, X } from 'lucide-react';
import { distanceRings, formatDistance, nearbyRadii, type NearbyQuery, type NearbyResult } from './useNearby';

export default function NearbyPanel({ query, result, error, canConfigure, changeRadius, editChurch, close }: {
  query: NearbyQuery;
  result?: NearbyResult;
  error?: string;
  canConfigure: boolean;
  changeRadius: (radius: number) => void;
  editChurch: () => void;
  close: () => void;
}) {
  const [visible, setVisible] = useState(20);
  const church = query.memberId === undefined;
  const title = church ? 'Distanțe față de biserică' : 'Membri în apropiere';
  const unavailable = church && result && !result.origin;
  const count = result?.members.length ?? 0;
  const rings = distanceRings(query);

  return <aside aria-label={title} onKeyDown={event => { if (event.key === 'Escape') close(); }}
    className="absolute inset-x-2 bottom-6 z-[1] max-h-[58%] overflow-auto rounded-2xl border border-line bg-surface shadow-sheet sm:inset-auto sm:left-4 sm:top-4 sm:max-h-[88%] sm:w-80">
    <div className="sticky top-0 z-[1] border-b border-line bg-surface px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold">{title}</h2>
          {result?.origin?.name && <p className="mt-1 text-sm font-medium">{result.origin.name}</p>}
          <p className="mt-1 text-sm text-ink-soft">Distanțe în linie dreaptă</p>
        </div>
        <button autoFocus onClick={close} className="-mr-1 rounded-lg p-2 hover:bg-ground" aria-label="Închide distanțele"><X size={18}/></button>
      </div>
      {!unavailable && <label className="mt-3 flex items-center justify-between gap-2 text-sm font-medium">
        Rază
        <select value={query.radius} onChange={event => changeRadius(Number(event.target.value))}
          className="min-h-10 rounded-lg border border-line-strong bg-ground px-2">
          {nearbyRadii.map(radius => <option key={radius} value={radius}>{formatDistance(radius)}</option>)}
        </select>
      </label>}
    </div>
    {error ? <p role="alert" className="p-4 text-sm">{error}</p>
      : !result ? <p role="status" className="p-4 text-sm">Se calculează distanțele…</p>
      : unavailable ? <p className="p-4 text-sm">Poziția bisericii trebuie confirmată pe hartă.</p>
      : <>
        <p className="p-4 text-sm text-ink-soft" aria-live="polite">
          {count === 1 ? 'O persoană găsită' : `${count} persoane găsite`}
          {result.excluded > 0 && <span className="mt-1 block">Fără poziție precisă · {result.excluded}</span>}
          {church && <span className="mt-1 block">Inele pe hartă · {rings.map(formatDistance).join(' · ')}</span>}
        </p>
        <ul className="divide-y divide-line border-t border-line">
          {result.members.slice(0, visible).map(person => <li key={person.id}>
            <Link href={'/dashboard/members/' + person.id} prefetch={false}
              className="flex items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-ground">
              <span className="min-w-0 break-words font-medium text-brand-ink">{person.fullName}</span>
              <span className="flex shrink-0 items-center gap-1 tabular-nums">{formatDistance(person.meters)} <ChevronRight size={14}/></span>
            </Link>
          </li>)}
        </ul>
        {count > visible && <button className="m-4 text-sm font-semibold text-brand-ink hover:underline"
          onClick={() => setVisible(value => value + 20)}>Afișează mai multe persoane</button>}
      </>}
    {church && canConfigure && !error && result && <button onClick={editChurch}
      className="mx-4 mb-4 mt-2 inline-flex min-h-10 items-center gap-2 rounded-lg border border-line-strong px-3 text-sm font-medium text-brand-ink hover:bg-ground">
      <MapPin size={16}/> {unavailable ? 'Alege poziția bisericii' : 'Actualizează poziția bisericii'}
    </button>}
  </aside>;
}
