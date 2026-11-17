'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { MemberTag } from '@/types';
import { memberTagApi } from '@/lib/memberTagApi';
import { listFieldClass } from '@/components/ui/ListToolbar';

interface TagFilterProps {
  id: string;
  value: number[];
  onChange: (tagIds: number[]) => void;
}

/** «Etichete» filter: tick one or more tags to see the members having any of them. */
export default function TagFilter({ id, value, onChange }: TagFilterProps) {
  const [tags, setTags] = useState<MemberTag[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    memberTagApi.list().then(res => setTags(res.data ?? [])).catch(() => setTags([]));
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const toggle = (tagId: number) =>
    onChange(value.includes(tagId) ? value.filter(v => v !== tagId) : [...value, tagId]);

  const chosen = tags.filter(tag => value.includes(tag.id));
  const summary = chosen.length === 0 ? 'Toate' : chosen.length === 1 ? chosen[0].name : `${chosen.length} etichete`;

  return (
    <div ref={box} className="relative sm:min-w-56">
      <span id={`${id}-label`} className="block text-sm font-semibold text-slate-800 mb-2">Etichete</span>
      <button
        type="button"
        id={id}
        aria-labelledby={`${id}-label ${id}`}
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className={`${listFieldClass} flex items-center justify-between gap-2 text-left`}
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute z-20 mt-1 w-full min-w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          {tags.length === 0 ? (
            <p className="px-2 py-2 text-sm text-slate-500">Nu există etichete.</p>
          ) : (
            <ul className="max-h-72 overflow-y-auto">
              {tags.map(tag => (
                <li key={tag.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50">
                    <input type="checkbox" checked={value.includes(tag.id)} onChange={() => toggle(tag.id)} className="h-4 w-4" />
                    <span className="text-sm text-slate-900">{tag.name}</span>
                    <span className="ml-auto text-xs text-slate-500">{tag.memberCount}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {value.length > 1 && <p className="px-2 pt-1 text-xs text-slate-500">Se arată membrii care au oricare dintre ele.</p>}
        </div>
      )}
    </div>
  );
}
