import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { api } from '@/lib/api';
import { memberMapHref } from '@/lib/communityMap';
import { formatted, type AddressRow, type Category } from './address-quality/quality';

type Match = Pick<AddressRow, 'id' | 'full_name' | Extract<keyof AddressRow, `address_${string}`>> & {
  precision_level: Category | null;
};

const positionLabels = {
  house: 'Număr stradal',
  confirmed: 'Poziție confirmată',
  street: 'Estimare pe stradă',
  locality: 'Estimare pe localitate',
  missing: 'Fără adresă',
  unmatched: 'Fără poziție',
};

export default function MemberSearch({ onSelect }: { onSelect: () => void }) {
  const [input, setInput] = useState('');
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ query: string; matches?: Match[] }>();
  const query = input.trim();
  const visible = open && query.length >= 2;

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.post<Match[]>('/community-map/search', { name: query }, true,
          AbortSignal.any([signal, AbortSignal.timeout(10000)]));
        if (!signal.aborted) setResult({ query, matches: data });
      } catch {
        if (!signal.aborted) setResult({ query });
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, visible]);

  const current = result?.query === query ? result : undefined;
  return <div className="relative z-10 w-full sm:max-w-sm"
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    onKeyDown={event => {
      if (event.key === 'Escape') {
        event.currentTarget.querySelector('input')?.focus();
        setOpen(false);
      }
    }}>
    <Search aria-hidden size={18} className="pointer-events-none absolute left-3 top-3.5 text-ink-muted"/>
    <input type="search" value={input} maxLength={255} aria-label="Caută un membru"
      placeholder="Caută un membru după nume"
      className="min-h-11 w-full rounded-xl border border-line-strong bg-ground py-2 pl-10 pr-3 text-sm"
      onFocus={() => setOpen(true)} onChange={event => {
        setInput(event.target.value);
        setResult(undefined);
        setOpen(true);
      }}/>
    {visible && <div className="absolute inset-x-0 top-full mt-1 max-h-[50dvh] overflow-auto rounded-xl border border-line bg-surface shadow-sheet">
      {!current ? <p role="status" className="p-3 text-sm">Se caută…</p>
        : !current.matches ? <p role="alert" className="p-3 text-sm">Căutarea a eșuat. Modifică numele și încearcă din nou.</p>
        : !current.matches.length ? <p role="status" className="p-3 text-sm">Niciun membru activ găsit.</p>
        : <ul className="divide-y divide-line" aria-label="Rezultatele căutării">
          {current.matches.map(member => (
            <li key={member.id}>
              <Link href={memberMapHref(member.id)} prefetch={false} scroll={false}
                className="flex items-center justify-between gap-3 p-3 hover:bg-ground focus:bg-ground"
                onClick={() => { setOpen(false); onSelect(); }}>
                <span className="min-w-0 break-words">
                  <strong className="block text-sm">{member.full_name}</strong>
                  <span className="block text-sm text-ink-soft">{formatted(member)}</span>
                  <span className="block text-xs text-ink-soft">
                    {positionLabels[member.precision_level ?? 'unmatched']} · Fișa #{member.id}
                  </span>
                </span>
                <ChevronRight className="shrink-0 text-brand-ink" size={16}/>
              </Link>
            </li>
          ))}
        </ul>}
    </div>}
  </div>;
}
