'use client';

import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { MemberTag } from '@/types';

interface MemberTagRowProps {
  tag: MemberTag;
  /** Resolves true when the rename was saved */
  onRename: (name: string) => Promise<boolean>;
  onDelete: () => void;
}

/** One tag on the settings page: name, how many members have it, rename inline, delete (not for built-in tags). */
export default function MemberTagRow({ tag, onRename, onDelete }: MemberTagRowProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(tag.name);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    if (await onRename(name)) setEditing(false);
    setSaving(false);
  };

  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      {editing ? (
        <input
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          maxLength={60}
          aria-label="Numele etichetei"
          className="min-h-12 flex-1 rounded-xl border border-slate-300 px-3 text-base focus:border-brand focus:outline-none"
        />
      ) : (
        <div className="flex-1">
          <p className="font-semibold text-slate-900">{tag.name}</p>
          <p className="text-sm text-slate-600">
            {tag.memberCount === 0 ? 'Niciun membru' : tag.memberCount === 1 ? '1 membru' : `${tag.memberCount} membri`}
            {tag.systemKey && ' · Vine cu aplicația, nu se poate șterge'}
          </p>
        </div>
      )}
      <div className="flex gap-2">
        {editing ? (
          <>
            <button type="button" onClick={() => { setEditing(false); setName(tag.name); }} className="min-h-12 rounded-xl px-4 font-medium text-slate-700 hover:bg-slate-100">
              Renunță
            </button>
            <button type="button" onClick={save} disabled={saving || !name.trim()} className="min-h-12 rounded-xl bg-brand px-5 font-semibold text-white hover:bg-brand-deep disabled:opacity-50">
              Salvează
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setEditing(true)} className="inline-flex min-h-12 items-center gap-2 rounded-xl px-3 font-medium text-brand-ink hover:bg-brand-50">
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Redenumește
            </button>
            {!tag.systemKey && (
              <button type="button" onClick={onDelete} className="inline-flex min-h-12 items-center gap-2 rounded-xl px-3 font-medium text-red-700 hover:bg-red-50">
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Șterge
              </button>
            )}
          </>
        )}
      </div>
    </li>
  );
}
