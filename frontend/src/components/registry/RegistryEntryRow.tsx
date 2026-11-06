'use client';

import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import type { RegistryEntryDto } from '@/lib/api/registry';
import { formatDayMonth } from '@/lib/registryNumber';
import { requestOutcome, secondaryLine, sourceHref } from './registryLabels';

/** Column layout shared by the rows and the header; on phones a row is a card. */
export const registryRowGrid =
  'grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 sm:grid-cols-[4.5rem_4rem_6.5rem_minmax(0,1fr)_auto]';

function DirectionPill({ entry }: { entry: RegistryEntryDto }) {
  const [label, tone] = entry.cancelledAt
    ? ['Anulat', 'bg-red-50 text-red-800']
    : entry.direction === 'in' ? ['Intrare', 'bg-brand-50 text-brand-ink'] : ['Ieșire', 'bg-emerald-50 text-emerald-800'];
  return <span className={`justify-self-end rounded-full px-3 py-1 text-sm font-semibold sm:justify-self-start ${tone}`}>{label}</span>;
}

interface RegistryEntryRowProps {
  entry: RegistryEntryDto;
  /** Null when this person may not cancel the row. */
  onCancel: (() => void) | null;
  /** Null when this person may not correct the row's text. */
  onEdit: (() => void) | null;
}

const rowButtonClass = 'min-h-11 rounded-xl border border-line-strong bg-white px-4 text-sm font-semibold';

export default function RegistryEntryRow({ entry, onCancel, onEdit }: RegistryEntryRowProps) {
  const { hasPermission } = useAuth();
  const cancelled = !!entry.cancelledAt;
  const href = sourceHref(entry, hasPermission);
  const strike = cancelled ? 'line-through text-ink-muted' : '';
  const outcome = requestOutcome(entry);
  return (
    <li data-testid="registry-row" className={`${registryRowGrid} border-b border-line p-4 last:border-b-0 sm:px-5 sm:py-3`}>
      <span data-testid="registry-number" className={`text-lg font-semibold text-ink ${strike}`}>{entry.number}</span>
      <span className="text-base text-ink-soft">{formatDayMonth(entry.registeredOn)}</span>
      <DirectionPill entry={entry} />
      <div className="col-span-3 min-w-0 sm:col-span-1">
        <p className={`text-base font-medium text-ink-body wrap-anywhere ${strike}`}>
          {href ? <Link href={href} className="text-brand-ink underline-offset-2 hover:underline">{entry.subject}</Link> : entry.subject}
        </p>
        <p className="text-sm text-ink-soft wrap-anywhere">
          {outcome && (
            <span data-testid="registry-outcome" className={`mr-2 rounded-full px-2 py-0.5 font-semibold ${outcome.tone}`}>{outcome.label}</span>
          )}
          {secondaryLine(entry)}
        </p>
      </div>
      {(onCancel || onEdit) && (
        <div className="col-span-3 mt-2 flex flex-wrap gap-2 sm:col-span-1 sm:mt-0 sm:flex-nowrap sm:justify-end">
          {onEdit && (
            <button type="button" onClick={onEdit} className={`${rowButtonClass} text-brand-ink hover:bg-brand-50`}>
              Corectează
            </button>
          )}
          {onCancel && (
            <button type="button" onClick={onCancel} className={`${rowButtonClass} text-red-700 hover:bg-red-50`}>
              Anulează
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** Grey, action-less row: the numbers given before the registry existed. */
export function StartNumberRow({ startNumber }: { startNumber: number }) {
  return (
    <li className="border-b border-line bg-slate-100 px-4 py-3 text-base text-ink-soft sm:px-5">
      Numerele mai mici de {startNumber} au fost date înainte de registru.
    </li>
  );
}
