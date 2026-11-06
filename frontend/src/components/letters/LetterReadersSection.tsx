'use client';

import { useCallback, useEffect, useState } from 'react';
import { UserPlus, Users, X } from 'lucide-react';
import { secondaryButtonClass } from '@/components/templates/templatePreview';
import MemberPicker from '@/components/projects/admin/MemberPicker';
import { letterApi, type ConfidentialReader } from '@/lib/letterApi';
import { useLeaderWords } from '@/hooks/useLeaderWords';
import { upperFirst } from '@/lib/leaderWords';

/**
 * A confidential letter's page, for pastors: the members allowed to read this one letter. They find it in Documentele
 * mele once it is issued, and only read and download it. A member with no account sees it once they make one.
 */
export default function LetterReadersSection({ letterId, issued }: { letterId: number; issued: boolean }) {
  const leader = useLeaderWords();
  const [readers, setReaders] = useState<ConfidentialReader[]>([]);
  const [chosen, setChosen] = useState<{ id: number; name: string } | null>(null);
  // A new key empties the picker after a member is added
  const [pickerKey, setPickerKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const response = await letterApi.readers(letterId);
    if (response.success && response.data) setReaders(response.data);
  }, [letterId]);

  useEffect(() => {
    load().catch(() => setError('Lista nu a putut fi încărcată.'));
  }, [load]);

  const run = async (action: () => Promise<{ success: boolean; message?: string }>) => {
    setBusy(true);
    setError('');
    try {
      const response = await action();
      if (!response.success) throw new Error(response.message);
      setChosen(null);
      setPickerKey(k => k + 1);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error && e.message ? e.message : 'Modificarea nu a reușit.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-6 rounded-2xl border border-violet-200 bg-violet-50/50 p-4 sm:p-5" aria-labelledby="letter-readers">
      <h2 id="letter-readers" className="flex items-center gap-2 font-semibold text-violet-900">
        <Users className="h-4 w-4" aria-hidden="true" /> Cine mai poate citi această scrisoare
      </h2>
      <p className="mt-1 text-sm text-slate-700">
        {upperFirst(leader.thePlural)} o văd mereu. Membrii adăugați aici o găsesc în Documentele mele{issued ? '' : ', după ce o emiți'}, doar
        pentru citit și descărcat. Nimeni altcineva nu o vede, nici administratorul.
      </p>

      {readers.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">Doar {leader.thePlural}, deocamdată.</p>
      ) : (
        <ul className="mt-3 divide-y divide-violet-100 rounded-xl border border-violet-200 bg-surface">
          {readers.map(r => (
            <li key={r.memberId} className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-medium text-slate-900">{r.name}</p>
                {!r.hasAccount && <p className="text-xs text-amber-800">Nu are cont încă. O va vedea când își face cont.</p>}
                {r.grantedByName && <p className="text-xs text-slate-500">Drept dat de {r.grantedByName}</p>}
              </div>
              <button type="button" disabled={busy} onClick={() => run(() => letterApi.removeReader(letterId, r.memberId))}
                className={`${secondaryButtonClass} text-red-700`} aria-label={`Scoate-l pe ${r.name} din listă`}>
                <X className="h-4 w-4" aria-hidden="true" /> Scoate
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="letter-reader" className="mb-1 block text-sm font-semibold text-slate-800">Adaugă un membru</label>
          <MemberPicker key={pickerKey} id="letter-reader" value={chosen} onChange={setChosen} />
        </div>
        <button type="button" disabled={busy || !chosen} onClick={() => chosen && run(() => letterApi.addReader(letterId, chosen.id))}
          className={`${secondaryButtonClass} disabled:opacity-50`}>
          <UserPlus className="h-4 w-4" aria-hidden="true" /> Adaugă
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
    </section>
  );
}
