'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useCallback, useEffect, useState } from 'react';
import { Lock, Plus, Power, Save, Trash2 } from 'lucide-react';
import ListPageHeader, { primaryButtonClass } from '@/components/ui/ListPageHeader';
import type { TemplateField } from '@/components/ui/RichTextEditor';
import LetterTypeEditor from '@/components/letters/LetterTypeEditor';
import ConfidentialBadge from '@/components/letters/ConfidentialBadge';
import { secondaryButtonClass } from '@/components/templates/templatePreview';
import { letterApi, type LetterType, type LetterTypeInput } from '@/lib/letterApi';

/** The type being edited: a saved one by id, or a new one not saved yet */
type Selection = number | 'new';

const NEW_TYPE: LetterTypeInput = {
  name: '', title: '', bodyMale: '', bodyFemale: '', bodyNeutral: null,
  signPastor: true, signSecretary: true, showStamp: true, isActive: true, isConfidential: false,
};

const inputOf = (t: LetterType): LetterTypeInput => ({
  name: t.name, title: t.title, bodyMale: t.bodyMale, bodyFemale: t.bodyFemale, bodyNeutral: t.bodyNeutral,
  signPastor: t.signPastor, signSecretary: t.signSecretary, showStamp: t.showStamp, isActive: t.isActive,
  isConfidential: t.isConfidential,
});

const same = (a: LetterTypeInput, b: LetterTypeInput) => JSON.stringify(a) === JSON.stringify(b);

/** Settings → letter types: each with a men's, women's and optional neutral text, signatures and stamp. */
export default function LetterModelsPage() {
  const [types, setTypes] = useState<LetterType[]>([]);
  const [fields, setFields] = useState<TemplateField[]>([]);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [draft, setDraft] = useState<LetterTypeInput>(NEW_TYPE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isPastor, setIsPastor] = useState(false);

  const saved = typeof selected === 'number' ? types.find(t => t.id === selected) : undefined;
  const dirty = selected === 'new' ? !same(draft, NEW_TYPE) : !!saved && !same(draft, inputOf(saved));

  const open = useCallback((selection: Selection, list: LetterType[]) => {
    setSelected(selection);
    const type = typeof selection === 'number' ? list.find(t => t.id === selection) : undefined;
    setDraft(type ? inputOf(type) : NEW_TYPE);
    setError('');
  }, []);

  useEffect(() => {
    letterApi.access().then(r => setIsPastor(r.data?.confidential === 'full')).catch(() => undefined);
  }, []);

  useEffect(() => {
    Promise.all([letterApi.listTypes(), letterApi.getFields()])
      .then(([list, fieldList]) => {
        if (list.success && list.data && fieldList.success && fieldList.data) {
          setTypes(list.data);
          setFields(fieldList.data);
          open(list.data[0]?.id ?? 'new', list.data);
        } else {
          setError(list.message || 'Tipurile de scrisori nu au putut fi încărcate.');
        }
      })
      .catch(() => setError('Tipurile de scrisori nu au putut fi încărcate.'))
      .finally(() => setLoading(false));
  }, [open]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const switchTo = async (selection: Selection) => {
    if (dirty && !await confirmAction('Modificări nesalvate', 'Ai modificări nesalvate. Renunți la ele?', 'Renunță la modificări', true)) return;
    setNotice('');
    open(selection, types);
  };

  const reload = async (selection: Selection) => {
    const list = await letterApi.listTypes();
    if (list.success && list.data) {
      setTypes(list.data);
      open(selection, list.data);
    }
  };

  const act = async (action: () => Promise<{ success: boolean; data?: LetterType | void; message?: string }>, done: string, after?: Selection) => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await action();
      if (!response.success) {
        setError(response.message || 'Modificarea nu a putut fi salvată.');
        return;
      }
      const id = response.data && typeof response.data === 'object' ? response.data.id : undefined;
      await reload(after ?? id ?? 'new');
      setNotice(done);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Modificarea nu a putut fi salvată.');
    } finally {
      setSaving(false);
    }
  };

  const save = () => {
    if (!draft.name.trim()) return setError('Scrie un nume pentru tipul de scrisoare.');
    if (!draft.title.trim()) return setError('Scrie titlul tipărit al scrisorii.');
    if (!draft.signPastor && !draft.signSecretary) return setError('Alege cel puțin o semnătură.');
    if (selected === 'new') {
      act(() => letterApi.createType(draft), 'Tipul de scrisoare a fost creat. Îl poți folosi din Scrisori → Scrisoare nouă.');
    } else if (saved) {
      act(() => letterApi.updateType(saved.id, draft), 'Modelul a fost salvat. Scrisorile noi îl vor folosi.');
    }
  };

  const toggleActive = () => {
    if (!saved) return;
    const input = { ...inputOf(saved), isActive: !saved.isActive };
    act(() => letterApi.updateType(saved.id, input),
      saved.isActive ? 'Tipul a fost dezactivat. Scrisorile deja făcute rămân în listă.' : 'Tipul a fost reactivat.', saved.id);
  };

  const remove = async () => {
    if (!saved || !await confirmAction(`Ștergi definitiv tipul „${saved.name}”?`, '', 'Șterge tipul', true)) return;
    const next = types.find(t => t.id !== saved.id)?.id ?? 'new';
    act(() => letterApi.deleteType(saved.id), 'Tipul de scrisoare a fost șters.', next);
  };

  return (
    <div>
      <ListPageHeader
        title="Modele scrisori"
        subtitle="Tipurile de scrisori pe care le emite biserica, fiecare cu textul pentru frate, pentru soră și, opțional, unul neutru pentru instituții. La emitere poți modifica scrisoarea pentru persoana respectivă."
      />

      {loading ? (
        <div className="py-16 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-b-2 border-brand"></div>
        </div>
      ) : selected === null ? (
        <p className="py-16 text-center text-slate-600">{error || 'Nu există tipuri de scrisori.'}</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <nav aria-label="Tipuri de scrisori" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:flex-col lg:overflow-visible">
            {types.map(t => {
              const active = t.id === selected;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => switchTo(t.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`shrink-0 rounded-xl border px-4 py-3 text-left transition lg:w-full ${
                    active ? 'border-brand bg-brand text-white' : 'border-line-strong bg-surface text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2 font-medium">
                    {t.name}
                    {t.isConfidential && <span className="sr-only">(confidențială)</span>}
                    {t.isConfidential && <Lock className="h-3.5 w-3.5" aria-hidden="true" />}
                    {active && dirty && <span className="h-2 w-2 rounded-full bg-amber-400" title="Modificări nesalvate" />}
                  </span>
                  <span className={`text-xs ${active ? 'text-white/80' : 'text-slate-500'}`}>
                    {t.isActive ? `${t.letterCount} ${t.letterCount === 1 ? 'scrisoare' : 'scrisori'}` : 'Inactiv'}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => switchTo('new')}
              aria-current={selected === 'new' ? 'page' : undefined}
              className={`flex shrink-0 items-center gap-2 rounded-xl border border-dashed px-4 py-3 font-medium lg:w-full ${
                selected === 'new' ? 'border-brand bg-brand-50 text-brand-ink' : 'border-line-strong text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Tip nou
            </button>
          </nav>

          <section aria-labelledby="letter-type-heading" className="min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-6">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <h2 id="letter-type-heading" className="text-xl font-semibold text-slate-900">
                {selected === 'new' ? 'Tip nou de scrisoare' : saved?.name}
              </h2>
              <div className="flex gap-2">
                {saved?.isConfidential && <ConfidentialBadge />}
                {saved && !saved.isActive && (
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">Inactiv</span>
                )}
                {dirty && <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">Modificări nesalvate</span>}
              </div>
            </div>

            <LetterTypeEditor
              editorKey={String(selected)}
              draft={draft}
              fields={fields}
              canMarkConfidential={isPastor}
              onChange={(patch) => {
                setNotice('');
                setDraft(previous => ({ ...previous, ...patch }));
              }}
            />

            <div role="status" aria-live="polite">
              {error && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
              {notice && <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
            </div>

            <div className="sticky bottom-0 -mx-4 mt-6 flex flex-col-reverse gap-3 border-t border-line bg-surface px-4 py-4 sm:-mx-6 sm:flex-row sm:items-center sm:px-6">
              {saved && saved.letterCount === 0 && (
                <button type="button" onClick={remove} disabled={saving} className={`${secondaryButtonClass} text-red-700`}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" /> Șterge
                </button>
              )}
              {saved && (
                <button type="button" onClick={toggleActive} disabled={saving || dirty} className={`${secondaryButtonClass} sm:mr-auto`}>
                  <Power className="h-4 w-4" aria-hidden="true" /> {saved.isActive ? 'Dezactivează' : 'Activează'}
                </button>
              )}
              <button
                type="button"
                onClick={save}
                disabled={!dirty || saving}
                className={`${primaryButtonClass} disabled:opacity-50 ${saved ? '' : 'sm:ml-auto'}`}
              >
                <Save className="h-5 w-5" aria-hidden="true" />
                {saving ? 'Se salvează…' : selected === 'new' ? 'Creează tipul' : 'Salvează modelul'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
