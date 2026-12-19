import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, RotateCcw, type LucideIcon } from 'lucide-react';
import { EVENT_TYPE_ICONS } from '@/components/events/eventDisplay';
import { STATUS_LABELS } from '@/lib/memberStatusChange';
import { entryLabels, formatDate, type Entry, type Kind } from './timeline';

const icons: Record<Kind, LucideIcon> = {
  arrival: ArrowDownLeft,
  departure: ArrowUpRight,
  return: RotateCcw,
  ...EVENT_TYPE_ICONS,
};

const participantLabels = {
  member: '', baptism_names: '', parents: 'Părinți', child: 'Copil',
  bride: 'Mireasă', groom: 'Mire', ordained: '', deceased: '',
};

const linkClass = 'inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-ink underline underline-offset-4';

export default function TimelineEntries({ entries, onEvent, canViewMembers, canViewEvents }: {
  entries: Entry[];
  onEvent: (id: number) => void;
  canViewMembers: boolean;
  canViewEvents: boolean;
}) {
  return <ol className="space-y-4">
    {entries.map(entry => {
      const Icon = icons[entry.kind];
      return <li key={entry.key} className="relative grid grid-cols-[2.25rem_minmax(0,1fr)] items-start gap-3">
        <span aria-hidden="true" className="z-10 grid size-9 place-items-center rounded-full border border-line bg-surface text-brand-ink">
          <Icon size={17} />
        </span>
        <div className="min-w-0 rounded-xl border border-line bg-surface px-3 py-2.5 sm:px-4">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h4 className="font-semibold text-ink">{entryLabels[entry.kind]}</h4>
            {entry.date ? <time className="text-sm text-ink-soft" dateTime={entry.date}>{formatDate(entry.date)}</time>
              : <span className="rounded-md border border-line px-2 py-0.5 text-xs font-medium text-ink-soft">
                {entry.dateIssue === 'unverified' ? 'Dată neverificată' : 'Dată lipsă'}
              </span>}
          </div>
          <div className="mt-1 whitespace-pre-line break-words text-sm text-ink">
            {entry.participants.map(({ role, name }) => <p key={role}>
              {participantLabels[role] && <span className="text-ink-soft">{participantLabels[role]}: </span>}{name}
            </p>)}
            {entry.departureStatus && <p className="text-ink-soft">{STATUS_LABELS[entry.departureStatus]}</p>}
            {entry.baptismCount !== null && <p className="text-ink-soft">Persoane botezate: {entry.baptismCount}</p>}
            {entry.ordinationRole && <p className="text-ink-soft">{entry.ordinationRole}</p>}
          </div>
          {canViewMembers && entry.memberId !== null && <Link className={linkClass} href={'/dashboard/members/' + entry.memberId}>
            Fișa membrului <ArrowUpRight size={14} aria-hidden="true" />
          </Link>}
          {canViewEvents && entry.eventId !== null && <button type="button" className={linkClass} onClick={() => onEvent(entry.eventId!)}>
            Detalii eveniment <ArrowUpRight size={14} aria-hidden="true" />
          </button>}
        </div>
      </li>;
    })}
  </ol>;
}
