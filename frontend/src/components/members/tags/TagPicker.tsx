'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { MemberTag, TagRef } from '@/types';
import { memberTagApi } from '@/lib/memberTagApi';
import { matchTags } from '@/lib/tagMatch';

interface TagPickerProps {
  memberId: number;
  memberName: string;
  initial: TagRef[];
  onSaved: (tags: TagRef[]) => void;
  onClose: () => void;
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Etichetele nu au putut fi salvate. Încercați din nou.');

/**
 * Picks a member's tags: existing tags first (matching what is typed, ignoring case and diacritics);
 * a new tag is created only on an explicit «Creează eticheta „…”», and only when no tag has that name.
 */
export default function TagPicker({ memberId, memberName, initial, onSaved, onClose }: TagPickerProps) {
  const [tags, setTags] = useState<MemberTag[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set(initial.map(tag => tag.id)));
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    memberTagApi.list().then(res => setTags(res.data ?? [])).catch(err => setError(errorText(err)));
  }, []);

  const { matches, exact } = useMemo(() => matchTags(tags, query), [tags, query]);
  const typed = query.replace(/\s+/g, ' ').trim();

  const toggle = (id: number) => setSelected(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const createTag = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await memberTagApi.create(typed);
      if (res.data) {
        setTags(current => [...current, res.data!]);
        setSelected(current => new Set(current).add(res.data!.id));
        setQuery('');
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await memberTagApi.setForMember(memberId, [...selected]);
      onSaved(res.data ?? []);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Dialog onDismiss={onClose}
      modified={selected.size !== initial.length || initial.some(tag => !selected.has(tag.id))} labelledBy="tag-picker-title" busy={busy}>
      <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] flex flex-col">
        <div className="p-6 pb-3">
          <h2 id="tag-picker-title" className="text-xl font-semibold text-slate-900">Etichete</h2>
          <p className="text-sm text-slate-600 mt-1">{memberName}</p>
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Caută sau scrie o etichetă nouă"
            aria-label="Caută sau scrie o etichetă nouă"
            maxLength={60}
            className="mt-4 w-full rounded-xl border border-slate-300 px-3 py-2 text-base focus:border-brand focus:outline-none"
          />
        </div>

        <div className="px-6 overflow-y-auto flex-1">
          {typed && !exact && (
            <button
              type="button"
              onClick={createTag}
              disabled={busy}
              className="mb-2 flex w-full items-center gap-2 rounded-xl border border-dashed border-brand-300 px-3 py-2 text-left text-sm font-medium text-brand-ink hover:bg-brand-50 disabled:opacity-50"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              Creează eticheta „{typed}”
            </button>
          )}
          <ul className="space-y-1">
            {matches.map(tag => (
              <li key={tag.id}>
                <label className="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-slate-50 cursor-pointer">
                  <input type="checkbox" checked={selected.has(tag.id)} onChange={() => toggle(tag.id)} className="h-4 w-4" />
                  <span className="text-sm text-slate-900">{tag.name}</span>
                </label>
              </li>
            ))}
          </ul>
          {tags.length > 0 && matches.length === 0 && !typed && <p className="text-sm text-slate-500 py-2">Nicio etichetă.</p>}
        </div>

        {error && <p role="alert" className="mx-6 mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div data-actions className="flex justify-end gap-3 p-6 pt-4">
          <button type="button" data-dismiss className="min-h-12 rounded-xl px-4 py-2 font-medium text-slate-700 hover:bg-slate-100">
            Renunță
          </button>
          <button type="button" onClick={save} disabled={busy} className="min-h-12 rounded-xl bg-brand px-6 py-2 font-semibold text-white hover:bg-brand-deep disabled:opacity-50">
            Salvează
          </button>
        </div>
      </div>
    </Dialog>
  );
}
