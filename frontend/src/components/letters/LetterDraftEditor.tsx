'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import RichTextEditor from '@/components/ui/RichTextEditor';
import CertificatePaper, { paperTitleClass } from '@/components/certificates/CertificatePaper';
import { letterApi, type LetterDraftPatch, type LetterWithHeader } from '@/lib/letterApi';
import { VARIANT_HINTS } from './letterLabels';

/** What a field with no value prints as (backend certificateText.ts MISSING_VALUE) */
export const MISSING_VALUE = '……………………';

type SaveState = 'saved' | 'saving' | 'failed';

/** The recipient block on the page, like the PDF prints it */
export function RecipientBlock({ name, address }: { name: string; address: string }) {
  return (
    <div className="mt-8 text-sm sm:ml-[55%]">
      <div>Către:</div>
      <div className="font-bold">{name || '…'}</div>
      {address.split('\n').filter(line => line.trim()).map((line, i) => <div key={i}>{line}</div>)}
    </div>
  );
}

/** Problems that stop a draft from being issued, in plain words; empty when it is ready. */
export function draftProblems(draft: Pick<LetterWithHeader, 'recipientName' | 'recipientAddress' | 'bodyHtml'>): string[] {
  const problems: string[] = [];
  if (!draft.recipientName.trim()) problems.push('Lipsește numele destinatarului.');
  if (!draft.recipientAddress.trim()) problems.push('Lipsește adresa destinatarului.');
  const gaps = draft.bodyHtml.split(MISSING_VALUE).length - 1;
  if (gaps === 1) problems.push('Textul are un câmp necompletat („……”). Scrie valoarea în locul lui.');
  if (gaps > 1) problems.push(`Textul are ${gaps} câmpuri necompletate („……”). Scrie valorile în locul lor.`);
  return problems;
}

/**
 * A draft as it will print: recipient, title, text and signatures, all editable. Changes are saved on their own a
 * moment after typing stops; `onSaved` gets the letter as stored.
 */
export default function LetterDraftEditor({ letter, onSaved, onSaveStateChange }: {
  letter: LetterWithHeader;
  onSaved: (letter: LetterWithHeader) => void;
  onSaveStateChange: (pending: boolean) => void;
}) {
  const [draft, setDraft] = useState(letter);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const pending = useRef<LetterDraftPatch>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = async () => {
    const patch = pending.current;
    pending.current = {};
    if (Object.keys(patch).length === 0) return;
    setSaveState('saving');
    try {
      const response = await letterApi.update(letter.id, patch);
      if (!response.success || !response.data) throw new Error(response.message);
      setSaveState(Object.keys(pending.current).length ? 'saving' : 'saved');
      onSaved({ ...response.data, header: letter.header });
    } catch {
      pending.current = { ...patch, ...pending.current };
      setSaveState('failed');
    }
  };

  useEffect(() => {
    onSaveStateChange(saveState !== 'saved');
  }, [saveState, onSaveStateChange]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    void flush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const change = (patch: LetterDraftPatch) => {
    setDraft(previous => ({ ...previous, ...patch }));
    pending.current = { ...pending.current, ...patch };
    setSaveState('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 1000);
  };

  return (
    <div>
      <div className="mb-4 grid gap-4 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-2 sm:p-5">
        <div>
          <label htmlFor="draft-recipient-name" className="mb-1 block text-sm font-semibold text-slate-800">Destinatar</label>
          <input id="draft-recipient-name" value={draft.recipientName} maxLength={255}
            onChange={e => change({ recipientName: e.target.value })}
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-green-500" />
          <p className="mt-1 text-xs text-slate-500">Text {VARIANT_HINTS[draft.variant]}.</p>
        </div>
        <div>
          <label htmlFor="draft-recipient-address" className="mb-1 block text-sm font-semibold text-slate-800">Adresa</label>
          <textarea id="draft-recipient-address" value={draft.recipientAddress} maxLength={1000} rows={2}
            onChange={e => change({ recipientAddress: e.target.value })}
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-green-500" />
        </div>
      </div>

      <div className="mb-2 flex items-center justify-end gap-1.5 text-sm" role="status" aria-live="polite">
        {saveState === 'saving' && <><Loader2 className="h-4 w-4 animate-spin text-slate-500" aria-hidden="true" /><span className="text-slate-600">Se salvează…</span></>}
        {saveState === 'saved' && <><Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /><span className="text-slate-600">Salvat</span></>}
        {saveState === 'failed' && (
          <button type="button" onClick={() => void flush()} className="inline-flex items-center gap-1.5 text-red-700 underline">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Nu s-a salvat. Încearcă din nou
          </button>
        )}
      </div>

      <CertificatePaper
        churchName={letter.header.churchName}
        churchAddress={letter.header.churchAddress}
        numberLine="Nr. … (se dă la emitere)"
        beforeTitle={<RecipientBlock name={draft.recipientName} address={draft.recipientAddress} />}
        title={
          <input
            type="text"
            aria-label="Titlul scrisorii"
            value={draft.title}
            maxLength={200}
            onChange={e => change({ title: e.target.value })}
            className={`${paperTitleClass} w-full rounded-lg border border-transparent bg-transparent text-center hover:border-slate-200 focus:border-slate-300 focus:outline-none`}
          />
        }
        pastorName={draft.signPastor ? letter.header.pastorName : null}
        secretaryName={draft.signSecretary ? letter.header.secretaryName : null}
        showStamp={draft.showStamp}
      >
        <RichTextEditor
          variant="document"
          value={draft.bodyHtml}
          label="Textul scrisorii"
          onChange={html => change({ bodyHtml: html })}
        />
      </CertificatePaper>
    </div>
  );
}
