'use client';

import { Dialog } from '@/components/feedback/Dialog';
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
    <Dialog onDismiss={onCancel} labelledBy="issue-letter-title" busy={issuing}>
      <div
        className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl"
        onClick={e => e.stopPropagation()}
      >
        <h2 id="issue-letter-title" className="text-xl font-semibold text-slate-900">Emiți scrisoarea?</h2>
        <p className="mt-3 text-slate-700">
          Scrisoarea către <strong>{recipientName}</strong> primește numărul următor din registrul de intrare-ieșire.
        </p>
        <p className="mt-2 text-slate-700">După emitere, textul nu mai poate fi schimbat. O greșeală se corectează anulând numărul și emițând din nou.</p>
        <div data-actions className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" data-dismiss disabled={issuing} className={secondaryButtonClass}>Mai verific</button>
          <button type="button" onClick={onConfirm} disabled={issuing} className={`${primaryButtonClass} disabled:opacity-50`} autoFocus>
            <Stamp className="h-5 w-5" aria-hidden="true" />
            {issuing ? 'Se emite…' : 'Da, emite scrisoarea'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
