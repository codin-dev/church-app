'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useState } from 'react';
import { Copy, Eye, PencilLine } from 'lucide-react';
import RichTextEditor, { type TemplateField } from '@/components/ui/RichTextEditor';
import CertificatePaper, { paperTitleClass } from '@/components/certificates/CertificatePaper';
import {
  TemplateFieldsHint, previewBodyClass, previewFailed, previewLoading, today, usePreview,
} from '@/components/templates/templatePreview';
import { letterApi, type LetterTypeInput, type LetterTypePreview, type LetterVariant } from '@/lib/letterApi';
import { VARIANT_HINTS, VARIANT_LABELS } from './letterLabels';
import { useLeaderWords } from '@/hooks/useLeaderWords';
import { upperFirst } from '@/lib/leaderWords';

const BODY_KEYS: Record<LetterVariant, 'bodyMale' | 'bodyFemale' | 'bodyNeutral'> = {
  M: 'bodyMale',
  F: 'bodyFemale',
  N: 'bodyNeutral',
};

const toggleClass = (on: boolean) =>
  `flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium ${on ? 'bg-slate-800 text-white' : 'text-slate-700 hover:bg-slate-100'}`;

/** The letter filled with a sample recipient, on a page like the printed one. */
function LetterTypePreviewPaper({ draft, variant }: { draft: LetterTypeInput; variant: LetterVariant }) {
  const bodyHtml = (variant === 'N' && !draft.bodyNeutral ? draft.bodyMale : draft[BODY_KEYS[variant]]) ?? '';
  const { preview, failed } = usePreview<LetterTypePreview>(
    () => letterApi.previewType(bodyHtml, variant), [bodyHtml, variant]
  );
  if (failed) return previewFailed;
  return (
    <CertificatePaper
      churchName={preview?.churchName}
      churchAddress={preview?.churchAddress}
      numberLine={`Nr. 12 din ${today()}`}
      title={<p className={paperTitleClass}>{draft.title || '…'}</p>}
      pastorName={draft.signPastor ? preview?.pastorName ?? '' : null}
      secretaryName={draft.signSecretary ? preview?.secretaryName ?? '' : null}
      showStamp={draft.showStamp}
    >
      {preview ? <div className={previewBodyClass} dangerouslySetInnerHTML={{ __html: preview.bodyHtml }} /> : previewLoading}
    </CertificatePaper>
  );
}

interface LetterTypeEditorProps {
  /** Changes when another type is opened, so the editor starts over */
  editorKey: string;
  draft: LetterTypeInput;
  fields: TemplateField[];
  onChange: (patch: Partial<LetterTypeInput>) => void;
  /** Only pastors may make a type confidential */
  canMarkConfidential: boolean;
}

/** Name, title, the three texts (men, women, neutral), signatures and stamp of one letter type. */
export default function LetterTypeEditor({ editorKey, draft, fields, onChange, canMarkConfidential }: LetterTypeEditorProps) {
  const leader = useLeaderWords();
  const [variant, setVariant] = useState<LetterVariant>('M');
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const bodyKey = BODY_KEYS[variant];

  const copyFrom = async (from: LetterVariant) => {
    const current = draft[bodyKey];
    if (current && !await confirmAction('Înlocuirea textului', `Înlocuiești textul ${VARIANT_HINTS[variant]} cu cel ${VARIANT_HINTS[from]}?`, 'Înlocuiește', true)) return;
    onChange({ [bodyKey]: draft[BODY_KEYS[from]] ?? '' });
  };

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="letter-type-name" className="mb-2 block text-sm font-semibold text-slate-800">Numele tipului</label>
          <input
            id="letter-type-name"
            type="text"
            value={draft.name}
            maxLength={150}
            placeholder="Scrisoare de informare"
            onChange={(e) => onChange({ name: e.target.value })}
            className="w-full rounded-xl border border-slate-300 px-3 py-3 focus:outline-none focus:ring-2 focus:ring-green-500"
          />
          <p className="mt-1 text-xs text-slate-500">Așa apare în lista de scrisori și în registru.</p>
        </div>
        <div>
          <label htmlFor="letter-type-title" className="mb-2 block text-sm font-semibold text-slate-800">Titlul tipărit</label>
          <input
            id="letter-type-title"
            type="text"
            value={draft.title}
            maxLength={200}
            placeholder="SCRISOARE DE INFORMARE"
            onChange={(e) => onChange({ title: e.target.value })}
            className="w-full rounded-xl border border-slate-300 px-3 py-3 focus:outline-none focus:ring-2 focus:ring-green-500"
          />
        </div>
      </div>

      <div className="mb-3 mt-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <span id="letter-variant-label" className="mb-2 block text-sm font-semibold text-slate-800">Textul scrisorii</span>
          <div role="tablist" aria-labelledby="letter-variant-label" className="inline-flex flex-wrap rounded-xl border border-slate-300 p-1">
            {(['M', 'F', 'N'] as LetterVariant[]).map(v => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={variant === v}
                onClick={() => setVariant(v)}
                className={`flex min-h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium ${
                  variant === v ? 'bg-brand text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {v === 'N' ? VARIANT_LABELS.N : `Pentru ${VARIANT_LABELS[v].toLowerCase()}`}
                {v === 'N' && <span className={`text-xs ${variant === v ? 'text-white/80' : 'text-slate-500'}`}>(opțional)</span>}
              </button>
            ))}
          </div>
        </div>
        <div className="inline-flex rounded-xl border border-slate-300 p-1" role="group" aria-label="Mod de afișare">
          <button type="button" aria-pressed={mode === 'edit'} onClick={() => setMode('edit')} className={toggleClass(mode === 'edit')}>
            <PencilLine className="h-4 w-4" aria-hidden="true" /> Editează
          </button>
          <button type="button" aria-pressed={mode === 'preview'} onClick={() => setMode('preview')} className={toggleClass(mode === 'preview')}>
            <Eye className="h-4 w-4" aria-hidden="true" /> Previzualizează
          </button>
        </div>
      </div>

      {variant === 'N' && (
        <p className="mb-3 rounded-xl border border-brand-200 bg-brand-50 p-3 text-sm text-brand-ink">
          Textul neutru se folosește când scrisoarea merge la o instituție sau la cineva căruia nu i se spune frate sau soră.
          Dacă îl lași gol, scrisoarea pornește de la textul pentru frate și îl corectezi în ciornă.
        </p>
      )}

      {mode === 'edit' ? (
        <>
          <RichTextEditor
            key={`${editorKey}-${variant}`}
            variant="document"
            value={draft[bodyKey] ?? ''}
            onChange={(html) => onChange({ [bodyKey]: html })}
            label={`Textul scrisorii ${VARIANT_HINTS[variant]}`}
            fields={fields}
          />
          <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
            <TemplateFieldsHint />
            <div className="flex flex-wrap gap-1">
              {(['M', 'F', 'N'] as LetterVariant[]).filter(v => v !== variant && draft[BODY_KEYS[v]]).map(v => (
                <button
                  key={v}
                  type="button"
                  onClick={() => copyFrom(v)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-brand-ink hover:bg-slate-100"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  Copiază textul {VARIANT_HINTS[v]}
                </button>
              ))}
            </div>
          </div>
        </>
      ) : (
        <>
          <p className="mb-2 text-xs text-slate-500">Cu un destinatar de exemplu; antetul și semnatarii sunt cei ai bisericii.</p>
          <LetterTypePreviewPaper draft={draft} variant={variant} />
        </>
      )}

      <fieldset className="mt-6">
        <legend className="mb-2 text-sm font-semibold text-slate-800">Semnează</legend>
        <div className="flex flex-wrap gap-3">
          {([['signPastor', upperFirst(leader.the)], ['signSecretary', 'Secretarul']] as const).map(([key, text]) => (
            <label key={key} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-slate-300 px-4">
              <input
                type="checkbox"
                checked={draft[key]}
                onChange={(e) => onChange({ [key]: e.target.checked })}
                className="h-5 w-5 accent-brand"
              />
              <span className="text-sm text-slate-800">{text}</span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">Numele lor se aleg în Slujitori Biserică → Semnatari documente.</p>
        <label className="mt-4 flex min-h-12 w-fit cursor-pointer items-center gap-3 rounded-xl border border-slate-300 px-4">
          <input
            type="checkbox"
            checked={draft.showStamp}
            onChange={(e) => onChange({ showStamp: e.target.checked })}
            className="h-5 w-5 accent-brand"
          />
          <span className="text-sm text-slate-800">Loc pentru ștampilă (L.S.) între semnături</span>
        </label>
      </fieldset>

      {canMarkConfidential && (
        <fieldset className="mt-6">
          <legend className="mb-2 text-sm font-semibold text-slate-800">Cine vede scrisorile</legend>
          <label className="flex w-fit cursor-pointer items-start gap-3 rounded-xl border border-slate-300 px-4 py-3">
            <input
              type="checkbox"
              checked={draft.isConfidential}
              onChange={(e) => onChange({ isConfidential: e.target.checked })}
              className="mt-0.5 h-5 w-5 accent-brand"
            />
            <span className="text-sm text-slate-800">
              Confidențială
              <span className="block text-xs text-slate-500">
                Doar {leader.thePlural} le scriu și le emit. Le mai văd doar cei pe care îi adaugi la Scrisori → Cine vede scrisorile
                confidențiale. Administratorul și secretarul nu le văd; în registru apare doar „Scrisoare confidențială”.
              </span>
            </span>
          </label>
        </fieldset>
      )}
    </>
  );
}
