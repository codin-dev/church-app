'use client';

import { Stamp } from 'lucide-react';
import { primaryButtonClass } from '@/components/ui/ListPageHeader';
import { secondaryButtonClass } from '@/components/templates/templatePreview';

/** Asks before issuing: the number is taken from the registry and the text can no longer change. */
export default function IssueLetterDialog({ recipientName, issuing, onConfirm, onCancel }: {
  recipientName: string;
  issuing: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" role="presentation" onClick={issuing ? undefined : onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="issue-letter-title"
        className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl"
        onClick={e => e.stopPropagation()}
      >
        <h2 id="issue-letter-title" className="text-xl font-semibold text-slate-900">Emiți scrisoarea?</h2>
        <p className="mt-3 text-slate-700">
          Scrisoarea către <strong>{recipientName}</strong> primește numărul următor din registrul de intrare-ieșire.
        </p>
        <p className="mt-2 text-slate-700">După emitere, textul nu mai poate fi schimbat. O greșeală se corectează anulând numărul și emițând din nou.</p>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onCancel} disabled={issuing} className={secondaryButtonClass}>Mai verific</button>
          <button type="button" onClick={onConfirm} disabled={issuing} className={`${primaryButtonClass} disabled:opacity-50`} autoFocus>
            <Stamp className="h-5 w-5" aria-hidden="true" />
            {issuing ? 'Se emite…' : 'Da, emite scrisoarea'}
          </button>
        </div>
      </div>
    </div>
  );
}
