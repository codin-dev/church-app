'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { memberApi } from '@/lib/memberApi';
import { fieldClass } from './ThresholdEditor';

type Option = { id: number; name: string };
type Props = {
  id: string;
  value: Option | null;
  onChange: (value: Option | null) => void;
  describedBy?: string;
  invalid?: boolean;
};

/** Optional member search with a 300 ms debounce; an empty value means anonymous. */
export default function MemberPicker({ id, value, onChange, describedBy, invalid }: Props) {
  const [text, setText] = useState('');
  const [options, setOptions] = useState<Option[]>([]);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const term = text.trim();
    if (value || term.length < 2) {
      seq.current++; // drop any search still in flight
      setOptions([]);
      setOpen(false);
      return;
    }
    const mine = ++seq.current;
    const timer = setTimeout(async () => {
      try {
        const res = await memberApi.getAll({ search: term, limit: 8, memberStatus: 'all' });
        if (mine !== seq.current) return;
        setFailed(false);
        setOptions((res.data?.members ?? []).map(m => ({ id: m.id, name: m.full_name || `${m.last_name} ${m.first_name}` })));
        setOpen(true);
      } catch {
        if (mine === seq.current) setFailed(true);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [text, value]);

  if (value) {
    return (
      <div className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-line bg-brand-50 px-4">
        <span id={id} className="font-semibold text-ink">{value.name}</span>
        <button type="button" aria-label="Scoate membrul ales" onClick={() => { onChange(null); setText(''); }}
          className="inline-flex h-12 w-12 items-center justify-center rounded-xl text-ink-soft hover:bg-white">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input id={id} role="combobox" aria-expanded={open && options.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-invalid={invalid ? true : undefined} aria-describedby={describedBy}
        placeholder="Caută după nume…" value={text} autoComplete="off" className={fieldClass}
        onChange={e => { setText(e.target.value); setOpen(true); }} />
      {open && text.trim().length >= 2 && (
        <ul id={`${id}-list`} role="listbox" aria-label="Membri găsiți" className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-line bg-white shadow-lg">
          {options.map(o => (
            <li key={o.id} role="option" aria-selected="false">
              <button type="button" onClick={() => { onChange(o); setOpen(false); }} className="min-h-12 w-full px-4 text-left text-ink hover:bg-ground">{o.name}</button>
            </li>
          ))}
          {options.length === 0 && <li className="px-4 py-3 text-sm text-ink-soft">{failed ? 'Căutarea nu a reușit. Încearcă din nou.' : 'Niciun membru găsit.'}</li>}
        </ul>
      )}
    </div>
  );
}
