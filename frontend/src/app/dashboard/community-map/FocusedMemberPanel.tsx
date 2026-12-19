import Link from 'next/link';
import { useState } from 'react';
import { ArrowUpRight, LocateFixed, MapPin, Pencil, X } from 'lucide-react';
import ContactField from '@/components/members/detail/ContactField';
import { formatted, label } from './address-quality/quality';
import ReviewDialog from './address-quality/ReviewDialog';
import { formatDistance } from './useNearby';
import { OccupantList } from './OccupantPanel';
import type { MapMember } from './useMemberFocus';
import type { MapPoint } from './useLiveMap';

interface Props {
  member?: MapMember;
  point?: MapPoint;
  failed: boolean;
  canEdit: boolean;
  close: () => void;
  refresh: () => void;
  onNearby: (id: number) => void;
}

export default function FocusedMemberPanel({ member, point, failed, canEdit, close, refresh, onNearby }: Props) {
  const [review, setReview] = useState<{ member: MapMember; mode: 'pin' | 'address' }>();
  const approximate = member?.category === 'street' || member?.category === 'locality';
  const unavailable = member && !point && !approximate;
  return <>
    <aside aria-label="Membrul selectat" onKeyDown={event => { if (event.key === 'Escape') close(); }}
      className="absolute inset-x-2 bottom-6 z-[1] max-h-[58%] overflow-auto rounded-2xl border border-line bg-surface shadow-sheet sm:inset-auto sm:left-4 sm:top-4 sm:max-h-[88%] sm:w-80">
      <div className="flex items-start justify-between gap-2 p-4">
        <div className="min-w-0 break-words">
          {failed ? <p role="alert" className="text-sm">Fișa nu este disponibilă pe harta membrilor activi. Verifică statutul membrului și accesul.</p>
            : !member ? <p role="status" className="text-sm">Se verifică adresa curentă…</p>
            : <>
              <h2 className="font-semibold">{member.full_name}</h2>
              <p className="mt-1 text-sm text-ink-soft">{formatted(member)}</p>
              <p className={'mt-2 text-sm font-medium ' + (point ? 'text-brand-ink' : 'text-ink-soft')}>
                {unavailable && member.latitude !== null ? 'Poziția se actualizează' : label(member)}
              </p>
            </>}
        </div>
        <button onClick={close} className="-mr-1 rounded-lg p-2 hover:bg-ground"
          aria-label="Închide detaliile membrului"><X size={18}/></button>
      </div>
      {member && <div className="space-y-2 border-t border-line px-4 py-3">
        {point && <div className="space-y-1">
          {member.churchDistanceMeters != null && <p className="text-sm text-ink-soft">
            Până la biserică · {formatDistance(member.churchDistanceMeters)} în linie dreaptă
          </p>}
          {member.beyondChurchRadius && <p className="text-sm text-ink-soft">La peste 50 km de biserică, în linie dreaptă.</p>}
          <button onClick={() => onNearby(member.id)}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line-strong px-3 text-sm font-semibold text-brand-ink hover:bg-ground">
            <LocateFixed size={16}/> Vezi membrii din apropiere
          </button>
        </div>}
        {(member.phone_number || member.email) && <div className="grid gap-1">
          <ContactField value={member.phone_number} kind="phone"/>
          <ContactField value={member.email} kind="email"/>
        </div>}
        <Link href={'/dashboard/members/' + member.id} prefetch={false}
          className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-brand-ink hover:underline">
          Deschide fișa membrului <ArrowUpRight size={16}/>
        </Link>
        {canEdit && !point && <div className="flex flex-wrap gap-x-4">
          <button onClick={() => setReview({ member, mode: 'address' })}
            className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-brand-ink hover:underline">
            <Pencil size={15}/> {member.category === 'missing' ? 'Completează adresa' : 'Verifică adresa'}
          </button>
          {member.address_city?.trim() && <button onClick={() => setReview({ member, mode: 'pin' })}
            className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-brand-ink hover:underline">
            <MapPin size={15}/> Verifică poziția
          </button>}
        </div>}
      </div>}
      {point && point.people > 1 && <div className="border-t border-line">
        <h3 className="px-4 pt-3 text-sm font-semibold">Gospodării la acest pin</h3>
        <OccupantList point={point} highlightId={member?.id}/>
      </div>}
    </aside>
    {review && !failed && <ReviewDialog row={review.member} mode={review.mode}
      onClose={() => setReview(undefined)} onSaved={() => { setReview(undefined); refresh(); }}/>}
  </>;
}
