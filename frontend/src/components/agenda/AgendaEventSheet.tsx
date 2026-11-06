'use client';

import { useState } from 'react';
import { CalendarDays, Clock, MapPin, Pencil, StickyNote, Trash2, UserRound } from 'lucide-react';
import { agendaApi, type AgendaEvent, type AgendaEventInput, type AgendaPerson } from '@/lib/api/agenda';
import BottomSheet from './BottomSheet';
import AgendaEventForm from './AgendaEventForm';
import { CATEGORIES, longDay, timeText } from './agendaDisplay';
import { primaryButtonClass, secondaryButtonClass } from '@/components/ui/ListPageHeader';
import { useLeaderWords } from '@/hooks/useLeaderWords';

interface AgendaEventSheetProps {
  /** null adds a new event */
  event: AgendaEvent | null;
  initialDate: string;
  canManage: boolean;
  people: AgendaPerson[];
  onClose: () => void;
  onChanged: (message: string) => void;
}

const FORM_ID = 'agenda-event-form';
const wideButton = (base: string) => `${base} w-full sm:w-full text-lg font-semibold`;

function DetailRow({ icon: Icon, children }: { icon: typeof Clock; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 py-3 text-lg text-ink-body">
      <Icon className="mt-0.5 h-6 w-6 shrink-0 text-ink-muted" aria-hidden />
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}

/** Tapping an event shows it plainly first; editing is one more tap, so a scroll never changes anything. */
export default function AgendaEventSheet({ event, initialDate, canManage, people, onClose, onChanged }: AgendaEventSheetProps) {
  const leader = useLeaderWords();
  const [editing, setEditing] = useState(!event);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (task: () => Promise<unknown>, message: string) => {
    setBusy(true);
    setError('');
    try {
      await task();
      onChanged(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nu s-a putut salva');
      setBusy(false);
    }
  };

  const save = (input: AgendaEventInput) => run(
    () => (event ? agendaApi.update(event.id, input) : agendaApi.create(input)),
    event ? 'Modificarea a fost salvată.' : `Evenimentul a fost adăugat. Ceilalți ${leader.pluralLower} au fost anunțați.`
  );

  const remove = () => event && run(() => agendaApi.remove(event.id), 'Evenimentul a fost șters.');

  if (editing) {
    return (
      <BottomSheet title={event ? 'Modifică evenimentul' : 'Eveniment nou'} onClose={onClose} footer={(
        <>
          {error && <p className="mb-3 text-base text-red-700" role="alert">{error}</p>}
          <button type="submit" form={FORM_ID} disabled={busy} className={wideButton(primaryButtonClass)}>
            {busy ? 'Se salvează…' : event ? 'Salvează modificările' : `Salvează și anunță ${leader.thePlural}`}
          </button>
        </>
      )}>
        <AgendaEventForm event={event} initialDate={initialDate} people={people} formId={FORM_ID} onSubmit={save} />
      </BottomSheet>
    );
  }

  const shown = event!;
  const { label, icon: CategoryIcon, tile } = CATEGORIES[shown.category];

  return (
    <BottomSheet title={shown.title} onClose={onClose} footer={canManage ? (
      <>
        {error && <p className="mb-3 text-base text-red-700" role="alert">{error}</p>}
        {confirmDelete ? (
          <div className="space-y-3">
            <p className="text-base text-ink-body">{`Sigur ștergeți evenimentul? Ceilalți ${leader.pluralLower} vor fi anunțați că s-a anulat.`}</p>
            <button type="button" onClick={remove} disabled={busy}
              className="flex min-h-12 w-full items-center justify-center rounded-xl bg-red-700 px-4 text-lg font-semibold text-white hover:bg-red-800 disabled:opacity-50">
              Da, șterge
            </button>
            <button type="button" onClick={() => setConfirmDelete(false)} className={wideButton(secondaryButtonClass)}>Nu</button>
          </div>
        ) : (
          <div className="flex gap-3">
            <button type="button" onClick={() => setEditing(true)} className={`${primaryButtonClass} text-lg font-semibold`}>
              <Pencil className="h-5 w-5" aria-hidden /> Modifică
            </button>
            <button type="button" onClick={() => setConfirmDelete(true)} aria-label="Șterge"
              className="flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-line-strong text-red-700 hover:bg-red-50">
              <Trash2 className="h-5 w-5" aria-hidden />
            </button>
          </div>
        )}
      </>
    ) : undefined}>
      <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ${tile}`}>
        <CategoryIcon className="h-4 w-4" aria-hidden /> {label}
      </span>
      <ul className="mt-2 divide-y divide-line">
        <DetailRow icon={CalendarDays}><span className="first-letter:uppercase inline-block">{longDay(shown.eventDate)}</span></DetailRow>
        <DetailRow icon={Clock}>{timeText(shown)}</DetailRow>
        {shown.location && <DetailRow icon={MapPin}>{shown.location}</DetailRow>}
        {shown.responsibleName && <DetailRow icon={UserRound}>Se ocupă: {shown.responsibleName}</DetailRow>}
        {shown.notes && <DetailRow icon={StickyNote}><span className="whitespace-pre-line">{shown.notes}</span></DetailRow>}
      </ul>
      {shown.createdByName && <p className="mt-3 text-sm text-ink-muted">Adăugat de {shown.createdByName}</p>}
    </BottomSheet>
  );
}
