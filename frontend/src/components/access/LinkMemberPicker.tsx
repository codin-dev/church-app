import { useEffect, useState } from 'react';
import { accessApi, type MemberOptionDto } from '@/lib/api/access';

/** Picks a member who has no account yet, to link this account to their record. */
export default function LinkMemberPicker({ onPick, onCancel }: { onPick: (memberId: number) => void; onCancel: () => void }) {
  const [search, setSearch] = useState('');
  const [options, setOptions] = useState<MemberOptionDto[]>([]);

  useEffect(() => {
    const timer = setTimeout(() => {
      accessApi.membersWithoutAccount(search).then(setOptions).catch(() => setOptions([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  return (
    <div className="mt-3 rounded-xl border border-line bg-slate-50 p-3">
      <label className="block text-sm font-semibold text-ink" htmlFor="link-member-search">Caută membrul</label>
      <input
        id="link-member-search"
        type="search"
        autoFocus
        value={search}
        onChange={e => setSearch(e.target.value)}
        className="mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-white px-3 text-base"
      />
      <ul className="mt-2 max-h-56 overflow-auto">
        {options.map(m => (
          <li key={m.id}>
            <button type="button" onClick={() => onPick(m.id)} className="w-full rounded-lg px-2 py-2 text-left hover:bg-white">
              <span className="font-semibold text-ink">{m.name}</span>
              {m.email && <span className="ml-2 text-sm text-slate-500">{m.email}</span>}
            </button>
          </li>
        ))}
        {options.length === 0 && <li className="px-2 py-2 text-slate-600">Niciun membru fără cont nu se potrivește.</li>}
      </ul>
      <button type="button" onClick={onCancel} className="mt-2 text-sm font-semibold text-slate-600 hover:underline">Renunță</button>
    </div>
  );
}
