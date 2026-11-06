'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { AgendaCategory, AgendaEvent, AgendaEventInput, AgendaPerson } from '@/lib/api/agenda';
import { CATEGORIES, CATEGORY_ORDER, guessCategory, longDay, quickDays, todayIso } from './agendaDisplay';

export const fieldClass =
  'w-full rounded-xl border border-slate-300 px-4 py-3 text-base text-ink focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus/20';
const chipBase = 'min-h-12 rounded-full border px-4 text-base font-medium transition whitespace-nowrap';
const chipOn = 'border-brand bg-brand text-white';
const chipOff = 'border-line-strong bg-surface text-slate-800 hover:bg-slate-50';

interface AgendaEventFormProps {
  event: AgendaEvent | null;
  initialDate: string;
  people: AgendaPerson[];
  /** The form's id, so the sheet's footer button can submit it */
  formId: string;
  onSubmit: (input: AgendaEventInput) => void;
}

function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return <label htmlFor={htmlFor} className="mb-2 block text-base font-semibold text-ink">{children}</label>;
}

/** Only "what" and "when" are needed; everything else is optional and mostly folded away. */
export default function AgendaEventForm({ event, initialDate, people, formId, onSubmit }: AgendaEventFormProps) {
  const today = todayIso();
  const [title, setTitle] = useState(event?.title ?? '');
  const [eventDate, setEventDate] = useState(event?.eventDate ?? initialDate);
  const [hasTime, setHasTime] = useState(!!event?.startTime);
  const [startTime, setStartTime] = useState(event?.startTime ?? '');
  const [endTime, setEndTime] = useState(event?.endTime ?? '');
  const [showEnd, setShowEnd] = useState(!!event?.endTime);
  const [location, setLocation] = useState(event?.location ?? '');
  const [category, setCategory] = useState<AgendaCategory>(event?.category ?? 'other');
  const [categoryPicked, setCategoryPicked] = useState(!!event);
  const [responsibleUserId, setResponsibleUserId] = useState<number | null>(event?.responsibleUserId ?? null);
  const [notes, setNotes] = useState(event?.notes ?? '');
  const [moreOpen, setMoreOpen] = useState(!!(event && (event.notes || event.responsibleUserId)));

  const changeTitle = (value: string) => {
    setTitle(value);
    if (!categoryPicked) setCategory(guessCategory(value) ?? 'other');
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      title: title.trim(),
      category,
      eventDate,
      startTime: hasTime && startTime ? startTime : null,
      endTime: hasTime && startTime && showEnd && endTime ? endTime : null,
      location: location.trim() || null,
      notes: notes.trim() || null,
      responsibleUserId,
    });
  };

  const CategoryIcon = CATEGORIES[category].icon;

  return (
    <form id={formId} onSubmit={submit} className="space-y-6 pt-2">
      <div>
        <Label htmlFor="agenda-title">Ce eveniment?</Label>
        <input id="agenda-title" value={title} onChange={e => changeTitle(e.target.value)} required maxLength={200}
          autoFocus={!event} enterKeyHint="next" placeholder="ex. Nuntă Popescu" className={`${fieldClass} text-lg`} />
        {category !== 'other' && (
          <p className="mt-2 flex items-center gap-2 text-sm text-ink-soft">
            <CategoryIcon className="h-4 w-4" aria-hidden /> {CATEGORIES[category].label}
          </p>
        )}
      </div>

      <div>
        <Label>Când?</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {quickDays(today).map(day => (
            <button key={day.iso} type="button" onClick={() => setEventDate(day.iso)}
              className={`${chipBase} ${eventDate === day.iso ? chipOn : chipOff}`}>{day.label}</button>
          ))}
        </div>
        <input type="date" aria-label="Altă zi" value={eventDate} required
          onChange={e => e.target.value && setEventDate(e.target.value)} className={`${fieldClass} mt-3`} />
        <p className="mt-2 text-base text-ink-soft first-letter:uppercase">{longDay(eventDate)}</p>
      </div>

      <div>
        <Label>La ce oră?</Label>
        <div className="flex gap-2">
          <button type="button" onClick={() => setHasTime(false)} className={`${chipBase} ${!hasTime ? chipOn : chipOff}`}>Toată ziua</button>
          <button type="button" onClick={() => setHasTime(true)} className={`${chipBase} ${hasTime ? chipOn : chipOff}`}>Alege ora</button>
        </div>
        {hasTime && (
          <div className="mt-3 space-y-3">
            <input type="time" aria-label="Ora de început" value={startTime} required
              onChange={e => setStartTime(e.target.value)} className={fieldClass} />
            {showEnd ? (
              <input type="time" aria-label="Ora de final" value={endTime} min={startTime || undefined}
                onChange={e => setEndTime(e.target.value)} className={fieldClass} />
            ) : (
              <button type="button" onClick={() => setShowEnd(true)} className="min-h-12 text-base font-medium text-brand-ink underline">
                + oră de final
              </button>
            )}
          </div>
        )}
      </div>

      <div>
        <Label htmlFor="agenda-location">Unde? <span className="font-normal text-ink-muted">(opțional)</span></Label>
        <input id="agenda-location" value={location} onChange={e => setLocation(e.target.value)} maxLength={200}
          placeholder="ex. Biserică, Localitatea Exemplu" className={fieldClass} />
      </div>

      <div className="rounded-2xl border border-line">
        <button type="button" onClick={() => setMoreOpen(!moreOpen)} aria-expanded={moreOpen}
          className="flex min-h-14 w-full items-center justify-between px-4 text-base font-semibold text-ink">
          Mai multe detalii
          <ChevronDown className={`h-5 w-5 transition ${moreOpen ? 'rotate-180' : ''}`} aria-hidden />
        </button>
        {moreOpen && (
          <div className="space-y-6 border-t border-line p-4">
            <div>
              <Label>Ce fel de eveniment</Label>
              <div className="grid grid-cols-2 gap-2">
                {CATEGORY_ORDER.map(key => {
                  const { label, icon: Icon } = CATEGORIES[key];
                  return (
                    <button key={key} type="button" onClick={() => { setCategory(key); setCategoryPicked(true); }}
                      className={`flex min-h-12 items-center gap-2 rounded-xl border px-3 text-left text-base ${category === key ? chipOn : chipOff}`}>
                      <Icon className="h-5 w-5 shrink-0" aria-hidden /> {label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <Label htmlFor="agenda-responsible">Cine se ocupă</Label>
              <select id="agenda-responsible" value={responsibleUserId ?? ''} className={fieldClass}
                onChange={e => setResponsibleUserId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">Nimeni anume</option>
                {people.map(person => <option key={person.user_id} value={person.user_id}>{person.name}</option>)}
              </select>
            </div>
            <div>
              <Label htmlFor="agenda-notes">Alte detalii</Label>
              <textarea id="agenda-notes" value={notes} onChange={e => setNotes(e.target.value)} rows={3} maxLength={5000}
                placeholder="ex. număr de telefon, ce trebuie pregătit" className={fieldClass} />
            </div>
          </div>
        )}
      </div>
    </form>
  );
}
