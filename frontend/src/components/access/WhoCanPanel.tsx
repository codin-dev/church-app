'use client';

import { useId, useMemo, useState } from 'react';
import { accessApi, type WhoCanDto, type ZonesDto } from '@/lib/api/access';
import { initialsOf } from './roleStyle';

interface Option { permission: string; description: string; zone: string }

function optionsFrom(zones: ZonesDto): Option[] {
  const seen = new Set<string>();
  const result: Option[] = [];
  for (const zone of zones.zones) {
    const perms = [...Object.values(zone.levels).flat(), ...(zone.approve ? [zone.approve] : [])];
    for (const permission of perms) {
      if (seen.has(permission)) continue;
      seen.add(permission);
      result.push({ permission, description: zones.descriptions[permission] ?? permission, zone: zone.label });
    }
  }
  return result;
}

/** Explains through which role a person has the permission; Admin only when nothing else gives it. */
function viaText(roles: WhoCanDto['people'][number]['roles']): string {
  const granting = roles.filter(r => r.key !== 'admin');
  if (granting.length === 0) return 'Administrator — acces complet';
  return `prin rolul ${granting.map(r => r.displayName).join(', ')}`;
}

export default function WhoCanPanel({ zones, onOpenUser }: { zones: ZonesDto | null; onOpenUser: (id: number) => void }) {
  const headingId = useId();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<WhoCanDto | null>(null);
  const [error, setError] = useState('');

  const options = useMemo(() => (zones ? optionsFrom(zones) : []), [zones]);
  const matches = options.filter(o => o.description.toLowerCase().includes(query.trim().toLowerCase()));
  const groups = [...new Set(matches.map(o => o.zone))];

  const choose = async (option: Option) => {
    setQuery(option.description);
    setOpen(false);
    setError('');
    try {
      setResult(await accessApi.whoCan(option.permission));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nu am putut afla cine are permisiunea.');
    }
  };

  return (
    <section aria-labelledby={headingId} className="rounded-2xl border-2 border-brand/40 bg-brand/5 p-4">
      <h2 id={headingId} className="text-lg font-semibold text-ink">Cine poate…?</h2>
      <div className="relative mt-2">
        <input
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label="Alege ce vrei să afli"
          value={query}
          placeholder="de exemplu: emite adeverințe"
          onFocus={() => setOpen(true)}
          onChange={e => { setQuery(e.target.value); setOpen(true); }}
          className="min-h-12 w-full rounded-xl border border-line-strong bg-white px-3 text-base text-ink"
        />
        {open && (
          <div id={listId} role="listbox" className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-line bg-white shadow-lg">
            {matches.length === 0 && <p className="p-3 text-slate-600">Nicio permisiune găsită.</p>}
            {groups.map(zone => (
              <div key={zone} role="group" aria-label={zone}>
                <p className="bg-slate-50 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{zone}</p>
                {matches.filter(o => o.zone === zone).map(option => (
                  <div
                    key={option.permission}
                    role="option"
                    aria-selected={result?.permission === option.permission}
                    tabIndex={0}
                    onClick={() => choose(option)}
                    onKeyDown={e => { if (e.key === 'Enter') choose(option); }}
                    className="cursor-pointer px-3 py-2.5 text-base text-ink hover:bg-brand/10 focus:bg-brand/10 focus:outline-none"
                  >
                    {option.description}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
      {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
      {result && (
        result.people.length === 0 ? (
          <p className="mt-3 text-slate-700">Nimeni în afară de administratori.</p>
        ) : (
          <ul className="mt-3 divide-y divide-dashed divide-brand/30">
            {result.people.map(person => (
              <li key={person.userId}>
                <button type="button" onClick={() => onOpenUser(person.userId)} className="flex w-full items-center gap-3 py-2 text-left">
                  <span aria-hidden="true" className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-white text-xs font-bold text-slate-700">
                    {initialsOf(person.name)}
                  </span>
                  <span className="font-semibold text-ink">{person.name}</span>
                  <span className="text-sm text-slate-600">{viaText(person.roles)}</span>
                </button>
              </li>
            ))}
          </ul>
        )
      )}
    </section>
  );
}
