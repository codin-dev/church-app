'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useState, type FormEvent } from 'react';
import type { ProjectInput } from '@/lib/api/projects';

export type ProjectFormValues = Pick<ProjectInput, 'title' | 'description' | 'contributionInfo'> & { slug: string };

type Props = {
  initial?: ProjectFormValues;
  submitLabel: string;
  onSubmit: (values: { title: string; slug?: string; description: string | null; contributionInfo: string | null }) => Promise<void>;
  onCancel?: () => void;
  onArchive?: () => Promise<void>;
  /** Shown instead of archiving for an archived project. */
  onReactivate?: () => Promise<void>;
};

function slugPreview(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const field = 'mt-1 w-full min-h-12 rounded-xl border border-line bg-white px-4 py-2 text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30';

export default function ProjectForm({ initial, submitLabel, onSubmit, onCancel, onArchive, onReactivate }: Props) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [info, setInfo] = useState(initial?.contributionInfo ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const shownSlug = slug.trim() || slugPreview(title);
  const hasLeftAction = Boolean(onArchive || onReactivate);

  const run = async (action: () => Promise<void>) => {
    setSaving(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nu am putut salva proiectul.');
      setSaving(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Scrie titlul proiectului.');
      return;
    }
    const typedSlug = slug.trim();
    void run(() =>
      onSubmit({
        title: title.trim(),
        ...(typedSlug && typedSlug !== initial?.slug ? { slug: typedSlug } : {}),
        description: description.trim() || null,
        contributionInfo: info.trim() || null,
      }),
    );
  };

  const handleArchive = async () => {
    if (!onArchive) return;
    if (!await confirmAction('Arhivezi proiectul?', 'Proiectul nu va mai fi public. Îl vei găsi în lista „Arhivate”.', 'Arhivează', true)) return;
    void run(onArchive);
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl space-y-5" noValidate>
      <div>
        <label htmlFor="project-title" className="font-semibold text-ink">Titlul proiectului</label>
        <input id="project-title" value={title} onChange={e => setTitle(e.target.value)} className={field} />
      </div>
      <div>
        <label htmlFor="project-slug" className="font-semibold text-ink">Link-ul paginii (opțional)</label>
        <input id="project-slug" value={slug} onChange={e => setSlug(e.target.value)} className={field} />
        <p className="mt-1 text-sm text-ink-soft">
          Adresa va fi <span className="font-mono">/proiecte/{shownSlug || '…'}</span>
        </p>
      </div>
      <div>
        <label htmlFor="project-description" className="font-semibold text-ink">Descriere</label>
        <textarea id="project-description" rows={4} value={description} onChange={e => setDescription(e.target.value)} className={field} />
      </div>
      <div>
        <label htmlFor="project-info" className="font-semibold text-ink">Cum poți contribui</label>
        <textarea id="project-info" rows={4} value={info} onChange={e => setInfo(e.target.value)} className={field} />
        <p className="mt-1 text-sm text-ink-soft">Apare pe pagina publică, de exemplu IBAN-ul sau locul cutiei.</p>
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {onArchive && !onReactivate && (
          <button type="button" onClick={handleArchive} disabled={saving} className="mr-auto min-h-12 rounded-xl border border-red-200 bg-white px-6 font-semibold text-red-800 hover:bg-red-50 disabled:opacity-60">
            Arhivează proiectul
          </button>
        )}
        {onReactivate && (
          <button type="button" onClick={() => void run(onReactivate)} disabled={saving} className="mr-auto min-h-12 rounded-xl border border-line bg-white px-6 font-semibold text-ink hover:bg-ground disabled:opacity-60">
            Reactivează proiectul
          </button>
        )}
        {onCancel && (
          <button type="button" onClick={onCancel} className={`${hasLeftAction ? '' : 'ml-auto '}min-h-12 rounded-xl border border-line bg-white px-6 font-semibold text-ink hover:bg-ground`}>
            Renunță
          </button>
        )}
        <button type="submit" disabled={saving} className={`${hasLeftAction || onCancel ? '' : 'ml-auto '}min-h-12 rounded-xl bg-brand px-6 font-semibold text-white hover:bg-brand-deep disabled:opacity-60`}>
          {saving ? 'Se salvează…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
