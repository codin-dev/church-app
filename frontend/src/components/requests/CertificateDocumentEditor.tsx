'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { certificateApi } from '@/lib/certificateApi';
import { VARIANT_LABELS } from '@/lib/certificateVariants';
import { CertificateDraft, CertificateDraftFields, CertificateRequestWithCertificate, Gender } from '@/types';
import RichTextEditor from '@/components/ui/RichTextEditor';
import CertificatePaper, { paperTitleClass } from '@/components/certificates/CertificatePaper';
import { RequestExtraData } from './requestHelpers';

interface CertificateDocumentEditorProps {
  request: CertificateRequestWithCertificate;
  certificateNumber: string;
  isRegenerating: boolean;
  data: RequestExtraData;
  onDataChange: (data: RequestExtraData) => void;
  /** Called with the gender the text is written for, or null while none is known */
  onGenderChange?: (gender: Gender | null) => void;
}

/** `09.02.2025`, as the registry prints certificate dates */
function formatDay(date: Date): string {
  return date.toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Bucharest' });
}

const SOURCE_HINTS: Record<NonNullable<CertificateDraft['genderSource']>, string> = {
  chosen: 'aleasă aici',
  request: 'din cerere',
  record: 'din fișa membrului',
};

/**
 * A certificate as it will print: header, title, the editable text and the signatures.
 * The text comes from the type's template (Setări → Modele adeverințe), in the men's or women's variant,
 * and follows the fields typed above it until the secretary edits it; once edited (data.bodyHtml),
 * the edited text is printed as is. data.gender and data.title override the variant and the title.
 */
export default function CertificateDocumentEditor({
  request,
  certificateNumber,
  isRegenerating,
  data,
  onDataChange,
  onGenderChange,
}: CertificateDocumentEditorProps) {
  const [draft, setDraft] = useState<CertificateDraft | null>(null);
  const [loadError, setLoadError] = useState(false);
  const loadedOnce = useRef(false);

  const fields: CertificateDraftFields = {
    transferToChurch: data.transferToChurch,
    childName: data.childName,
    schoolName: data.schoolName,
    className: data.className,
    gender: data.gender,
  };
  const fieldsKey = JSON.stringify(fields);

  // Text for the fields typed so far; waits for a pause in typing after the first load.
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const response = await certificateApi.getDraft(request.id, JSON.parse(fieldsKey));
        if (!cancelled && response.success && response.data) {
          setDraft(response.data);
          setLoadError(false);
          loadedOnce.current = true;
        }
      } catch {
        if (!cancelled) setLoadError(true);
      }
    }, loadedOnce.current ? 400 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [request.id, fieldsKey]);

  const gender: Gender | null = (data.gender as Gender | undefined) ?? draft?.gender ?? null;
  useEffect(() => {
    onGenderChange?.(draft ? gender : null);
  }, [draft, gender, onGenderChange]);

  const edited = typeof data.bodyHtml === 'string';
  const value: string | undefined = edited ? data.bodyHtml : draft?.defaultBodyHtml;
  const labels = VARIANT_LABELS[draft?.audience ?? 'member'];

  const chooseGender = async (next: Gender) => {
    if (next === gender) return;
    if (edited) {
      if (!await confirmAction('Înlocuirea textului', `Ai modificat textul. Îl înlocuiești cu textul pentru ${labels[next].toLowerCase()}?`, 'Înlocuiește', true)) return;
      const { bodyHtml: _discarded, ...rest } = data;
      onDataChange({ ...rest, gender: next });
      return;
    }
    onDataChange({ ...data, gender: next });
  };

  const resetText = async () => {
    if (!await confirmAction('Restabilește textul inițial', 'Revii la textul din model? Modificările tale la text și titlu se pierd.', 'Restabilește', true)) return;
    const { bodyHtml: _body, title: _title, ...rest } = data;
    onDataChange(rest);
  };

  const issuedAt = isRegenerating && request.certificate?.issued_at
    ? new Date(request.certificate.issued_at)
    : new Date();
  const grades: { date?: string; grade?: string }[] = request.certificate_type === 'sunday_school' && Array.isArray(data.grades)
    ? data.grades.filter((g: { date?: string; grade?: string }) => g.date || g.grade)
    : [];
  const title = typeof data.title === 'string' ? data.title : draft?.title ?? '';
  const customized = edited || (typeof data.title === 'string' && data.title !== draft?.templateTitle);

  return (
    <section aria-labelledby="certificate-text-heading" className="mb-4">
      <h3 id="certificate-text-heading" className="text-sm font-semibold text-slate-800">Adeverința</h3>
      <p className="mb-3 text-xs text-slate-500">
        Modifică orice doar pentru această adeverință.{' '}
        <Link href="/dashboard/settings/certificate-models" className="font-medium text-brand-ink underline">
          Modelele
        </Link>{' '}
        se schimbă din Setări.
      </p>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="sr-only">Varianta textului</legend>
          <span className="text-sm font-medium text-slate-700" aria-hidden="true">Text pentru</span>
          <div className="inline-flex rounded-xl border border-slate-300 p-1">
            {(['M', 'F'] as Gender[]).map(option => (
              <label
                key={option}
                className={`flex min-h-10 cursor-pointer items-center rounded-lg px-4 text-sm font-medium ${
                  gender === option ? 'bg-brand text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <input
                  type="radio"
                  name={`certificate-gender-${request.id}`}
                  value={option}
                  checked={gender === option}
                  onChange={() => chooseGender(option)}
                  className="sr-only"
                />
                {labels[option]}
              </label>
            ))}
          </div>
          {draft && gender && (
            <span className="text-xs text-slate-500">
              {data.gender ? SOURCE_HINTS.chosen : draft.genderSource ? SOURCE_HINTS[draft.genderSource] : ''}
            </span>
          )}
        </fieldset>
        {customized && (
          <button
            type="button"
            onClick={resetText}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-brand-ink hover:bg-slate-100"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Textul din model
          </button>
        )}
      </div>

      {draft && !gender && (
        <p role="alert" className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {draft.audience === 'child'
            ? 'Nu știm dacă e băiat sau fată. Alege mai sus, ca textul să folosească forma corectă.'
            : 'În fișa membrului nu e trecut genul. Alege mai sus dacă e frate sau soră.'}
        </p>
      )}
      {edited && (
        <p className="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          Ai modificat textul, așa că nu se mai actualizează singur când schimbi câmpurile de mai sus.
        </p>
      )}

      <CertificatePaper
        churchName={draft?.churchName}
        churchAddress={draft?.churchAddress}
        numberLine={`Nr. ${certificateNumber || '…'} din ${formatDay(issuedAt)}`}
        title={
          <input
            type="text"
            aria-label="Titlul adeverinței"
            value={title}
            maxLength={200}
            onChange={(e) => onDataChange({ ...data, title: e.target.value })}
            className={`${paperTitleClass} w-full rounded-lg border border-transparent bg-transparent text-center hover:border-slate-200 focus:border-slate-300 focus:outline-none`}
          />
        }
        pastorName={draft && !draft.signPastor ? null : draft?.pastorName ?? ''}
        secretaryName={draft && !draft.signSecretary ? null : draft?.secretaryName ?? ''}
        showStamp={draft?.showStamp ?? true}
        after={grades.length > 0 && (
          <div className="ml-6 mt-4 text-sm sm:ml-10">
            <div className="mb-1 font-bold">Calificative primite:</div>
            {grades.map((g, i) => (
              <div key={i}>{g.date} - Nota: {g.grade}</div>
            ))}
          </div>
        )}
      >
        {value !== undefined ? (
          <RichTextEditor
            variant="document"
            value={value}
            label="Textul adeverinței"
            onChange={(html) => onDataChange({ ...data, bodyHtml: html })}
          />
        ) : (
          <div className="flex min-h-64 items-center justify-center rounded-xl border border-dashed border-slate-300 font-sans text-sm text-slate-500">
            {loadError ? 'Textul nu a putut fi încărcat. Închide și redeschide fereastra.' : 'Se pregătește textul…'}
          </div>
        )}
      </CertificatePaper>
    </section>
  );
}
