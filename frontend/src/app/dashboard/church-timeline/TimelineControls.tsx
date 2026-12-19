import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { kindLabels, months, type Kind } from './timeline';

export const fieldClass = 'min-h-11 rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-brand';
export const buttonClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-ground focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-45';

export default function TimelineControls({ month, changeMonth, playing, togglePlayback, kind, kinds, changeKind }: {
  month: number;
  changeMonth: (month: number) => void;
  playing: boolean;
  togglePlayback: () => void;
  kind: Kind | 'all';
  kinds: Kind[];
  changeKind: (kind: Kind | 'all') => void;
}) {
  const PlaybackIcon = playing ? Pause : Play;
  return <div className="flex flex-wrap items-end gap-3">
    <div className="min-w-0 flex-1 sm:flex-none">
      <label htmlFor="timeline-month" className="mb-1.5 block text-sm font-medium">Luna</label>
      <div className="flex gap-1">
        <button type="button" className={buttonClass} aria-label="Luna anterioară"
          disabled={month === 1} onClick={() => changeMonth(month === 0 ? 12 : month - 1)}>
          <ChevronLeft size={17} aria-hidden="true" />
        </button>
        <select id="timeline-month" className={fieldClass + ' min-w-0 flex-1'} value={month}
          onChange={event => changeMonth(Number(event.target.value))}>
          <option value={0}>Tot anul</option>
          {months.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
        </select>
        <button type="button" className={buttonClass} aria-label="Luna următoare"
          disabled={month === 12} onClick={() => changeMonth(month + 1)}>
          <ChevronRight size={17} aria-hidden="true" />
        </button>
      </div>
    </div>
    <button type="button" className={buttonClass + ' min-w-27'} onClick={togglePlayback}>
      <PlaybackIcon size={16} aria-hidden="true" /> {playing ? 'Pauză' : 'Redă'}
    </button>
    <div className="min-w-0 basis-full sm:basis-auto">
      <label htmlFor="timeline-kind" className="text-sm font-medium">Tipul înregistrării</label>
      <select id="timeline-kind" className={fieldClass + ' mt-1.5 block w-full'} value={kind}
        onChange={event => changeKind(event.target.value as Kind | 'all')}>
        <option value="all">Toate tipurile</option>
        {kinds.map(value => <option key={value} value={value}>{kindLabels[value]}</option>)}
      </select>
    </div>
  </div>;
}
