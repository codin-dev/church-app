'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, Eye, FileSignature, FileText, PencilLine, RotateCcw, Save } from 'lucide-react';
import ListPageHeader, { primaryButtonClass } from '@/components/ui/ListPageHeader';
import RichTextEditor from '@/components/ui/RichTextEditor';
import CertificatePaper, { paperTitleClass } from '@/components/certificates/CertificatePaper';
import { getCertificateTypeName } from '@/components/requests/RequestsList';
import { certificateApi } from '@/lib/certificateApi';
import { previewBodyClass, previewFailed, previewLoading, secondaryButtonClass, today, usePreview, TemplateFieldsHint } from '@/components/templates/templatePreview';
import { VARIANT_LABELS } from '@/lib/certificateVariants';
import { upperFirst } from '@/lib/leaderWords';
import { useLeaderWords } from '@/hooks/useLeaderWords';
import {
  CertificateRequestTemplate, CertificateTemplate, CertificateTemplateInput, CertificateTemplatePreview, Gender,
} from '@/types';

/** The two documents each certificate type has: the certificate itself and the request that asks for it */
type Doc = 'certificate' | 'request';
type Drafts = Record<string, CertificateTemplateInput>;
type Lists = Record<Doc, CertificateTemplate[]>;

const draftKey = (doc: Doc, type: string) => `${doc}:${type}`;

/** A request template in the certificate template's shape (it has no title or signatures, and speaks for the applicant) */
const fromRequest = (r: CertificateRequestTemplate): CertificateTemplate => ({
  ...r, title: '', signPastor: false, signSecretary: false, showStamp: false, audience: 'member',
});

const inputOf = (t: CertificateTemplate): CertificateTemplateInput => ({
  title: t.title, bodyMale: t.bodyMale, bodyFemale: t.bodyFemale, signPastor: t.signPastor, signSecretary: t.signSecretary,
  showStamp: t.showStamp,
});

const sameInput = (a: CertificateTemplateInput, b: CertificateTemplateInput) =>
  a.title === b.title && a.bodyMale === b.bodyMale && a.bodyFemale === b.bodyFemale
  && a.signPastor === b.signPastor && a.signSecretary === b.signSecretary && a.showStamp === b.showStamp;

const formatSavedAt = (iso: string) =>
  new Date(iso).toLocaleString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** The certificate filled with sample data, on a page like the printed one. */
function CertificatePreview({ type, gender, draft }: { type: string; gender: Gender; draft: CertificateTemplateInput }) {
  const bodyHtml = gender === 'M' ? draft.bodyMale : draft.bodyFemale;
  const { preview, failed } = usePreview<CertificateTemplatePreview>(
    () => certificateApi.previewTemplate(type, bodyHtml, gender), [type, bodyHtml, gender]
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

/** The request filled with sample data, laid out like its PDF (backend/src/templates/requests/request.html). */
function RequestPreview({ type, gender, draft }: { type: string; gender: Gender; draft: CertificateTemplateInput }) {
  const bodyHtml = gender === 'M' ? draft.bodyMale : draft.bodyFemale;
  const { preview, failed } = usePreview<{ bodyHtml: string }>(
    () => certificateApi.previewRequestTemplate(type, bodyHtml, gender), [type, bodyHtml, gender]
  );
  if (failed) return previewFailed;
  return (
    <div className="-mx-2 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:mx-0 sm:p-4">
      <div className="mx-auto max-w-[210mm] bg-white px-3 py-5 font-serif text-black shadow-sm sm:px-10 sm:py-10">
        {preview ? <div className={previewBodyClass} dangerouslySetInnerHTML={{ __html: preview.bodyHtml }} /> : previewLoading}
        <div className="mt-12 flex justify-between gap-6 text-sm">
          <span>Data <span className="inline-block min-w-24 border-b border-dotted border-black">{today()}</span></span>
          <span>Semnătura <span className="inline-block min-w-32 border-b border-dotted border-black">&nbsp;</span></span>
        </div>
      </div>
    </div>
  );
}

/**
 * Settings → for each certificate type, the certificate (title, men's and women's text, signatures)
 * and the request that asks for it (men's and women's text, following the applicant).
 */
export default function CertificateTemplatesPage() {
  const leader = useLeaderWords();
  const [lists, setLists] = useState<Lists>({ certificate: [], request: [] });
  const [drafts, setDrafts] = useState<Drafts>({});
  const [activeType, setActiveType] = useState('');
  const [doc, setDoc] = useState<Doc>('certificate');
  const [variant, setVariant] = useState<Gender>('M');
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  /** Takes a fresh list from the server, keeping unsaved drafts of everything but `replacing`. */
  const applyList = useCallback((which: Doc, list: CertificateTemplate[], replacing?: string) => {
    setLists(previous => ({ ...previous, [which]: list }));
    setDrafts(previous => {
      const next = { ...previous };
      for (const t of list) {
        const key = draftKey(which, t.type);
        if (!next[key] || key === replacing) next[key] = inputOf(t);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    Promise.all([certificateApi.getTemplates(), certificateApi.getRequestTemplates()])
      .then(([certificates, requests]) => {
        if (certificates.success && certificates.data && requests.success && requests.data) {
          applyList('certificate', certificates.data);
          applyList('request', requests.data.map(fromRequest));
          setActiveType(certificates.data[0]?.type ?? '');
        } else {
          setError(certificates.message || requests.message || 'Modelele nu au putut fi încărcate.');
        }
      })
      .catch(() => setError('Modelele nu au putut fi încărcate.'))
      .finally(() => setLoading(false));
  }, [applyList]);

  const savedOf = (which: Doc, type: string) => lists[which].find(t => t.type === type);
  const isDirty = (which: Doc, type: string) => {
    const t = savedOf(which, type);
    const d = drafts[draftKey(which, type)];
    return !!t && !!d && !sameInput(d, inputOf(t));
  };
  const typeDirty = (type: string) => isDirty('certificate', type) || isDirty('request', type);
  const anyDirty = lists.certificate.some(t => typeDirty(t.type));

  const saved = savedOf(doc, activeType);
  const draft = drafts[draftKey(doc, activeType)];
  const labels = saved ? VARIANT_LABELS[saved.audience] : VARIANT_LABELS.member;
  const fields = useMemo(() => saved?.fields ?? [], [saved]);
  const isRequest = doc === 'request';

  // Unsaved changes survive switching types and documents; leaving the page asks first.
  useEffect(() => {
    if (!anyDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [anyDirty]);

  const update = (patch: Partial<CertificateTemplateInput>) => {
    setNotice('');
    const key = draftKey(doc, activeType);
    setDrafts(previous => ({ ...previous, [key]: { ...previous[key], ...patch } }));
  };
  const bodyKey = variant === 'M' ? 'bodyMale' : 'bodyFemale';
  const otherBodyKey = variant === 'M' ? 'bodyFemale' : 'bodyMale';

  const copyFromOther = async () => {
    if (!draft) return;
    const other = labels[variant === 'M' ? 'F' : 'M'].toLowerCase();
    if (!await confirmAction('Înlocuirea textului', `Înlocuiești textul pentru ${labels[variant].toLowerCase()} cu cel pentru ${other}? Apoi adaptează formele (ex. membru/membră).`, 'Înlocuiește', true)) return;
    update({ [bodyKey]: draft[otherBodyKey] });
  };

  type ListResponse = { success: boolean; data?: CertificateTemplate[]; message?: string };
  const run = async (action: () => Promise<ListResponse>, done: string) => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await action();
      if (response.success && response.data) {
        applyList(doc, response.data, draftKey(doc, activeType));
        setNotice(done);
      } else {
        setError(response.message || 'Modelul nu a putut fi salvat.');
      }
    } catch (e: any) {
      setError(e?.message || 'Modelul nu a putut fi salvat.');
    } finally {
      setSaving(false);
    }
  };
  const asTemplates = async (response: Promise<{ success: boolean; data?: CertificateRequestTemplate[]; message?: string }>): Promise<ListResponse> => {
    const r = await response;
    return { ...r, data: r.data?.map(fromRequest) };
  };

  const save = () => {
    if (!draft) return;
    if (isRequest) {
      run(() => asTemplates(certificateApi.saveRequestTemplate(activeType, { bodyMale: draft.bodyMale, bodyFemale: draft.bodyFemale })),
        'Modelul cererii a fost salvat. Cererile trimise de acum îl vor folosi.');
      return;
    }
    if (!draft.title.trim()) return setError('Scrie un titlu pentru adeverință.');
    if (!draft.signPastor && !draft.signSecretary) return setError('Alege cel puțin o semnătură.');
    run(() => certificateApi.saveTemplate(activeType, draft), 'Modelul a fost salvat. Adeverințele emise de acum îl vor folosi.');
  };
  const reset = async () => {
    if (isRequest) {
      if (!await confirmAction('Revii la modelul inițial al cererii?', 'Se înlocuiesc ambele variante ale textului.', 'Restabilește', true)) return;
      run(() => asTemplates(certificateApi.resetRequestTemplate(activeType)), 'Cererea a revenit la textul inițial.');
      return;
    }
    if (!await confirmAction('Revii la modelul inițial al adeverinței?', 'Se înlocuiesc titlul, ambele variante ale textului și semnăturile.', 'Restabilește', true)) return;
    run(() => certificateApi.resetTemplate(activeType), 'Modelul a revenit la textul inițial.');
  };
  const discard = async () => {
    if (saved && await confirmAction('Renunți la modificări?', 'Documentul va reveni la ultima versiune salvată.', 'Renunță la modificări', true)) {
      setDrafts(previous => ({ ...previous, [draftKey(doc, activeType)]: inputOf(saved) }));
    }
  };

  const variantChanged = (gender: Gender) => {
    const key = gender === 'M' ? 'bodyMale' : 'bodyFemale';
    return !!saved && !!draft && draft[key] !== saved[key];
  };

  return (
    <div>
      <ListPageHeader
        title="Modele adeverințe"
        subtitle="Pentru fiecare adeverință: textul adeverinței și al cererii, cu o variantă pentru bărbați și una pentru femei. La emitere poți modifica adeverința pentru persoana respectivă."
      />

      {loading ? (
        <div className="py-16 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-b-2 border-brand"></div>
        </div>
      ) : !saved || !draft ? (
        <p className="py-16 text-center text-slate-600">{error || 'Nu există modele.'}</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
          {/* Certificate types: a column on large screens, a scrolling row on phones */}
          <nav aria-label="Tipuri de adeverințe" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:flex-col lg:overflow-visible">
            {lists.certificate.map(t => {
              const active = t.type === activeType;
              const customized = !t.isDefault || !savedOf('request', t.type)?.isDefault;
              return (
                <button
                  key={t.type}
                  type="button"
                  onClick={() => {
                    setActiveType(t.type);
                    setError('');
                    setNotice('');
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`shrink-0 rounded-xl border px-4 py-3 text-left transition lg:w-full ${
                    active ? 'border-brand bg-brand text-white' : 'border-line-strong bg-surface text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2 font-medium">
                    {getCertificateTypeName(t.type)}
                    {typeDirty(t.type) && <span className="h-2 w-2 rounded-full bg-amber-400" title="Modificări nesalvate" />}
                  </span>
                  <span className={`text-xs ${active ? 'text-white/80' : 'text-slate-500'}`}>
                    {customized ? 'Personalizat' : 'Text inițial'}
                  </span>
                </button>
              );
            })}
          </nav>

          <section aria-labelledby="template-heading" className="min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-6">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <h2 id="template-heading" className="text-xl font-semibold text-slate-900">{getCertificateTypeName(activeType)}</h2>
              {isDirty(doc, activeType) && (
                <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">Modificări nesalvate</span>
              )}
            </div>

            {/* The document being edited */}
            <div role="tablist" aria-label="Document" className="mb-2 grid grid-cols-2 gap-2 sm:inline-grid sm:w-auto">
              {([['certificate', 'Adeverința', FileText], ['request', 'Cererea', FileSignature]] as const).map(([which, text, Icon]) => (
                <button
                  key={which}
                  type="button"
                  role="tab"
                  aria-selected={doc === which}
                  onClick={() => {
                    setDoc(which);
                    setError('');
                    setNotice('');
                  }}
                  className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-5 font-medium ${
                    doc === which ? 'border-brand bg-brand-50 text-brand-ink' : 'border-line-strong bg-surface text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {text}
                  {isDirty(which, activeType) && <span className="h-2 w-2 rounded-full bg-amber-400" aria-label="modificări nesalvate" />}
                </button>
              ))}
            </div>
            <p className="mb-5 text-sm text-slate-600">
              {isRequest
                ? 'Cererea pe care o semnează solicitantul; se generează când trimite cererea din cont. Textul urmează genul solicitantului (la școala duminicală, al părintelui).'
                : 'Documentul emis de biserică, cu număr din registru.'}{' '}
              {saved.isDefault || !saved.updatedAt
                ? 'Folosește textul inițial al aplicației.'
                : `Personalizat${saved.updatedByName ? ` de ${saved.updatedByName}` : ''}, ultima dată pe ${formatSavedAt(saved.updatedAt)}.`}
            </p>

            {!isRequest && (
              <>
                <label htmlFor="template-title" className="mb-2 block text-sm font-semibold text-slate-800">Titlul documentului</label>
                <input
                  id="template-title"
                  type="text"
                  value={draft.title}
                  maxLength={200}
                  onChange={(e) => update({ title: e.target.value })}
                  className="mb-5 w-full rounded-xl border border-slate-300 px-3 py-3 focus:outline-none focus:ring-2 focus:ring-green-500"
                />
              </>
            )}

            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <span id="variant-label" className="mb-2 block text-sm font-semibold text-slate-800">
                  {isRequest ? 'Textul cererii' : 'Textul adeverinței'}
                </span>
                <div role="tablist" aria-labelledby="variant-label" className="inline-flex rounded-xl border border-slate-300 p-1">
                  {(['M', 'F'] as Gender[]).map(gender => (
                    <button
                      key={gender}
                      type="button"
                      role="tab"
                      aria-selected={variant === gender}
                      onClick={() => setVariant(gender)}
                      className={`flex min-h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium ${
                        variant === gender ? 'bg-brand text-white' : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Pentru {labels[gender].toLowerCase()}
                      {variantChanged(gender) && <span className="h-2 w-2 rounded-full bg-amber-400" aria-label="modificat" />}
                    </button>
                  ))}
                </div>
              </div>
              <div className="inline-flex rounded-xl border border-slate-300 p-1" role="group" aria-label="Mod de afișare">
                <button
                  type="button"
                  aria-pressed={mode === 'edit'}
                  onClick={() => setMode('edit')}
                  className={`flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium ${mode === 'edit' ? 'bg-slate-800 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                >
                  <PencilLine className="h-4 w-4" aria-hidden="true" /> Editează
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'preview'}
                  onClick={() => setMode('preview')}
                  className={`flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium ${mode === 'preview' ? 'bg-slate-800 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                >
                  <Eye className="h-4 w-4" aria-hidden="true" /> Previzualizează
                </button>
              </div>
            </div>

            {mode === 'edit' ? (
              <>
                <RichTextEditor
                  key={`${doc}-${activeType}-${variant}`}
                  variant="document"
                  value={draft[bodyKey]}
                  onChange={(html) => update({ [bodyKey]: html })}
                  label={`${isRequest ? 'Textul cererii' : 'Textul adeverinței'} pentru ${labels[variant].toLowerCase()}`}
                  fields={fields}
                />
                <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
                  <TemplateFieldsHint extra={isRequest ? ' Data și semnătura solicitantului se adaugă singure la final.' : undefined} />
                  <button type="button" onClick={copyFromOther} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-brand-ink hover:bg-slate-100">
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    Copiază din varianta pentru {labels[variant === 'M' ? 'F' : 'M'].toLowerCase()}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="mb-2 text-xs text-slate-500">
                  {isRequest ? 'Cu date de exemplu.' : 'Cu date de exemplu; antetul și semnatarii sunt cei ai bisericii.'}
                </p>
                {isRequest
                  ? <RequestPreview type={activeType} gender={variant} draft={draft} />
                  : <CertificatePreview type={activeType} gender={variant} draft={draft} />}
              </>
            )}

            {!isRequest && (
              <fieldset className="mt-6">
                <legend className="mb-2 text-sm font-semibold text-slate-800">Semnează</legend>
                <div className="flex flex-wrap gap-3">
                  {([['signPastor', upperFirst(leader.the)], ['signSecretary', 'Secretarul']] as const).map(([key, text]) => (
                    <label key={key} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-slate-300 px-4">
                      <input
                        type="checkbox"
                        checked={draft[key]}
                        onChange={(e) => update({ [key]: e.target.checked })}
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
                    onChange={(e) => update({ showStamp: e.target.checked })}
                    className="h-5 w-5 accent-brand"
                  />
                  <span className="text-sm text-slate-800">Loc pentru ștampilă (L.S.) între semnături</span>
                </label>
              </fieldset>
            )}

            <div role="status" aria-live="polite">
              {error && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
              {notice && <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
            </div>

            <div className="sticky bottom-0 -mx-4 mt-6 flex flex-col-reverse gap-3 border-t border-line bg-surface px-4 py-4 sm:-mx-6 sm:flex-row sm:items-center sm:px-6">
              {!saved.isDefault && (
                <button type="button" onClick={reset} disabled={saving} className={`${secondaryButtonClass} sm:mr-auto`}>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Textul inițial
                </button>
              )}
              {isDirty(doc, activeType) && (
                <button type="button" onClick={discard} disabled={saving} className={`${secondaryButtonClass} ${saved.isDefault ? 'sm:ml-auto' : ''}`}>
                  Renunță la modificări
                </button>
              )}
              <button
                type="button"
                onClick={save}
                disabled={!isDirty(doc, activeType) || saving}
                className={`${primaryButtonClass} disabled:opacity-50 ${saved.isDefault && !isDirty(doc, activeType) ? 'sm:ml-auto' : ''}`}
              >
                <Save className="h-5 w-5" aria-hidden="true" />
                {saving ? 'Se salvează…' : isRequest ? 'Salvează cererea' : 'Salvează modelul'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
