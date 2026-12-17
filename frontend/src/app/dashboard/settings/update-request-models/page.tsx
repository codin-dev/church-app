'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useCallback, useEffect, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import ListPageHeader, { primaryButtonClass } from '@/components/ui/ListPageHeader';
import RichTextEditor, { type TemplateField } from '@/components/ui/RichTextEditor';
import ShortTemplateEditor from '@/components/updateRequests/ShortTemplateEditor';
import { TemplateFieldsHint, previewBodyClass, previewFailed, previewLoading, secondaryButtonClass, usePreview } from '@/components/templates/templatePreview';
import { updateRequestApi } from '@/lib/updateRequestApi';
import type { UpdateRequestTemplate, UpdateRequestTemplateKey } from '@/types';

const TITLES: Record<UpdateRequestTemplateKey, string> = {
  short_no_account: 'SMS și WhatsApp — membru fără cont activ',
  short_with_account: 'SMS și WhatsApp — membru cu cont',
  email_no_account: 'Email — membru fără cont activ',
  email_with_account: 'Email — membru cu cont',
};

const isEmail = (key: UpdateRequestTemplateKey) => key.startsWith('email_');
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Nu s-a putut salva. Încercați din nou.');
const formatSavedAt = (iso: string) =>
  new Date(iso).toLocaleString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

type Draft = { subject: string; body: string };
const draftOf = (t: UpdateRequestTemplate): Draft => ({ subject: t.subject ?? '', body: t.body });

/** The text filled with sample data and this installation's links. */
function Preview({ templateKey, draft }: { templateKey: UpdateRequestTemplateKey; draft: Draft }) {
  const { preview, failed } = usePreview<{ subject: string | null; body: string }>(
    () => updateRequestApi.previewTemplate(templateKey, isEmail(templateKey) ? draft : { body: draft.body }),
    [templateKey, draft.subject, draft.body]
  );
  if (failed) return previewFailed;
  if (!preview) return previewLoading;
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      {preview.subject !== null && <p className="mb-3 text-sm"><span className="font-semibold">Subiect:</span> {preview.subject}</p>}
      {isEmail(templateKey)
        ? <div className={previewBodyClass} dangerouslySetInnerHTML={{ __html: preview.body }} />
        : <p className="whitespace-pre-wrap text-base leading-7 text-slate-900">{preview.body}</p>}
    </div>
  );
}

/** Settings → Modele cerere actualizare date: the four texts a data update request goes out with. */
export default function UpdateRequestModelsPage() {
  const [templates, setTemplates] = useState<UpdateRequestTemplate[]>([]);
  const [fields, setFields] = useState<TemplateField[]>([]);
  const [active, setActive] = useState<UpdateRequestTemplateKey>('short_no_account');
  const [drafts, setDrafts] = useState<Partial<Record<UpdateRequestTemplateKey, Draft>>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await updateRequestApi.templates();
      if (response.data) {
        setTemplates(response.data.templates);
        setFields(response.data.fields);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const saved = templates.find(t => t.key === active);
  const draft = drafts[active] ?? (saved ? draftOf(saved) : null);
  const dirty = (key: UpdateRequestTemplateKey) => {
    const t = templates.find(x => x.key === key);
    const d = drafts[key];
    return !!t && !!d && (d.body !== t.body || (isEmail(key) && d.subject !== (t.subject ?? '')));
  };
  const update = (change: Partial<Draft>) => draft && setDrafts(previous => ({ ...previous, [active]: { ...draft, ...change } }));

  const run = async (action: () => Promise<unknown>, done: string) => {
    setSaving(true); setError(''); setNotice('');
    try {
      await action();
      setDrafts(previous => ({ ...previous, [active]: undefined }));
      await load();
      setNotice(done);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };
  const save = () => draft && run(
    () => updateRequestApi.saveTemplate(active, isEmail(active) ? draft : { body: draft.body }), 'Textul a fost salvat.');
  const reset = async () => {
    if (await confirmAction('Restabilește textul inițial', 'Revii la textul inițial al mesajului?', 'Restabilește', true)) {
      run(() => updateRequestApi.resetTemplate(active), 'S-a revenit la textul inițial.');
    }
  };

  return (
    <div>
      <ListPageHeader
        title="Modele cerere actualizare date"
        subtitle="Mesajul prin care cereți unui membru să-și actualizeze datele, trimis din fișa lui. Membrul fără cont activ primește linkul de activare; cel cu cont, linkul site-ului."
      />
      {loading ? (
        <div className="py-16 text-center"><div className="mx-auto h-8 w-8 animate-spin rounded-full border-b-2 border-brand"></div></div>
      ) : !saved || !draft ? (
        <p className="py-16 text-center text-slate-600">{error || 'Nu există modele.'}</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <nav aria-label="Mesaje" className="flex flex-col gap-2">
            {templates.map(t => (
              <button
                key={t.key}
                type="button"
                onClick={() => { setActive(t.key); setError(''); setNotice(''); }}
                aria-current={t.key === active ? 'page' : undefined}
                className={`rounded-xl border px-4 py-3 text-left ${t.key === active ? 'border-brand bg-brand text-white' : 'border-line-strong bg-surface text-slate-800 hover:bg-slate-50'}`}
              >
                <span className="flex items-center gap-2 font-medium">
                  {TITLES[t.key]}
                  {dirty(t.key) && <span className="h-2 w-2 rounded-full bg-amber-400" title="Modificări nesalvate" />}
                </span>
                <span className={`text-xs ${t.key === active ? 'text-white/80' : 'text-slate-500'}`}>{t.isDefault ? 'Text inițial' : 'Personalizat'}</span>
              </button>
            ))}
          </nav>

          <section aria-labelledby="template-heading" className="min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-6">
            <h2 id="template-heading" className="mb-2 text-xl font-semibold text-slate-900">{TITLES[active]}</h2>
            <p className="mb-5 text-sm text-slate-600">
              {saved.isDefault || !saved.updatedAt
                ? 'Folosește textul inițial al aplicației.'
                : `Personalizat${saved.updatedByName ? ` de ${saved.updatedByName}` : ''}, ultima dată pe ${formatSavedAt(saved.updatedAt)}.`}
            </p>

            {isEmail(active) ? (
              <>
                <label htmlFor="email-subject" className="mb-2 block text-sm font-semibold text-slate-800">Subiectul emailului</label>
                <input
                  id="email-subject"
                  type="text"
                  value={draft.subject}
                  maxLength={200}
                  onChange={(e) => update({ subject: e.target.value })}
                  className="mb-5 w-full rounded-xl border border-slate-300 px-3 py-3 focus:outline-none focus:ring-2 focus:ring-brand"
                />
                <RichTextEditor
                  key={active}
                  variant="document"
                  value={draft.body}
                  onChange={(html) => update({ body: html })}
                  label="Textul emailului"
                  fields={fields}
                />
                <div className="mt-2">
                  <TemplateFieldsHint extra=" Linkurile apar în email ca butoane: «Activează contul» sau «Intră în cont»." />
                </div>
              </>
            ) : (
              <ShortTemplateEditor id="short-text" label="Textul mesajului" value={draft.body} onChange={(body) => update({ body })} fields={fields} />
            )}

            <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-800">Cum arată, cu date de exemplu</h3>
            <Preview templateKey={active} draft={draft} />

            <div role="status" aria-live="polite">
              {error && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
              {notice && <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
            </div>

            <div className="mt-6 flex flex-col-reverse gap-3 border-t border-line pt-4 sm:flex-row sm:items-center">
              {!saved.isDefault && (
                <button type="button" onClick={reset} disabled={saving} className={`${secondaryButtonClass} sm:mr-auto`}>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" /> Revino la textul inițial
                </button>
              )}
              <button
                type="button"
                onClick={save}
                disabled={!dirty(active) || saving}
                className={`${primaryButtonClass} disabled:opacity-50 ${saved.isDefault ? 'sm:ml-auto' : ''}`}
              >
                <Save className="h-5 w-5" aria-hidden="true" /> {saving ? 'Se salvează…' : 'Salvează'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
