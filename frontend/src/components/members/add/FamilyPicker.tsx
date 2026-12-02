'use client';

import { useEffect, useMemo, useState } from 'react';
import { familyApi, FamilyStats } from '@/lib/familyApi';
import { normalizeForSearch } from '@/lib/stringUtils';
import { inputClass, labelClass } from '../form/fieldStyles';

interface FamilyPickerProps {
  idPrefix: string;
  value: FamilyStats | null;
  onChange: (family: FamilyStats | null) => void;
}

/** Search-as-you-type list of the church's families */
export default function FamilyPicker({ idPrefix, value, onChange }: FamilyPickerProps) {
  const [families, setFamilies] = useState<FamilyStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState(value?.family_name ?? '');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    familyApi.getAllStats()
      .then(response => setFamilies(response.data ?? []))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, []);

  const matches = useMemo(() => {
    const term = normalizeForSearch(search);
    if (!term) return families.slice(0, 20);
    return families
      .filter(family => normalizeForSearch(`${family.family_name} ${family.head_name}`).includes(term))
      .slice(0, 20);
  }, [families, search]);

  const inputId = `${idPrefix}-family-search`;
  return (
    <div>
      <label htmlFor={inputId} className={labelClass}>Familia</label>
      <div className="relative">
        <input
          id={inputId}
          type="text"
          value={search}
          onChange={event => { setSearch(event.target.value); onChange(null); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 100)}
          placeholder={loading ? 'Se încarcă familiile…' : 'Caută după numele familiei…'}
          disabled={loading}
          autoComplete="off"
          className={inputClass}
        />
        {open && !loading && matches.length > 0 && (
          <div className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
            {matches.map(family => (
              <button
                key={family.id}
                type="button"
                onMouseDown={event => event.preventDefault()}
                onClick={() => { onChange(family); setSearch(family.family_name); setOpen(false); }}
                className="w-full border-b px-4 py-3 text-left last:border-b-0 hover:bg-brand-50"
              >
                <span className="block font-medium text-slate-900">{family.family_name}</span>
                <span className="text-sm text-slate-500">{family.head_name} · {family.member_count} persoane</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {value && <p className="mt-2 text-sm font-medium text-emerald-700">✓ Familia aleasă: {value.family_name}</p>}
      {loadError && <p className="mt-2 text-sm text-red-600">Nu am putut încărca familiile.</p>}
      {!loading && !value && search && matches.length === 0 && (
        <p className="mt-2 text-sm text-slate-500">Nu s-a găsit nicio familie. Încearcă alt nume.</p>
      )}
    </div>
  );
}
