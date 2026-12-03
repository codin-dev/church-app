'use client';

import { useEffect, useState } from 'react';
import { memberApi, type MemberStatusHistoryEntry } from '@/lib/memberApi';
import { formatDay, STATUS_LABELS } from '@/lib/memberStatusChange';
import type { Member } from '@/types';

/** The member's comings and goings, the latest first; the day they joined closes the list */
export default function MemberStatusHistory({ member, version }: { member: Member; version: number }) {
  const [entries, setEntries] = useState<MemberStatusHistoryEntry[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    memberApi.getStatusHistory(member.id)
      .then(response => { if (!cancelled) setEntries(response.data ?? []); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [member.id, version]);

  const joined = formatDay(member.member_since ? String(member.member_since) : null);

  return (
    <div className="rounded-2xl border border-line bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-xl font-semibold">Istoric status</h2>
      {failed && <p className="text-slate-500">Nu am putut încărca istoricul.</p>}
      {!failed && entries === null && <p className="text-slate-500">Se încarcă…</p>}
      {entries && (
        <ol className="space-y-3">
          {entries.map(entry => (
            <li key={entry.id} className="flex flex-wrap justify-between gap-2 border-b border-line pb-3 last:border-0">
              <div>
                <p className="font-medium text-slate-900">
                  {entry.status === 'active' ? 'Reactivat' : STATUS_LABELS[entry.status]}
                  {entry.transfer_to_church ? ` la ${entry.transfer_to_church}` : ''}
                </p>
                {entry.reason && entry.reason !== entry.status && <p className="text-sm text-slate-600">Motiv: {entry.reason}</p>}
                {entry.notes && <p className="whitespace-pre-wrap text-sm text-slate-600">{entry.notes}</p>}
                {entry.changed_by_name && <p className="text-xs text-slate-500">Trecut de {entry.changed_by_name}</p>}
              </div>
              <p className="text-sm text-slate-600">{formatDay(entry.effective_date)}</p>
            </li>
          ))}
          {joined && (
            <li className="flex justify-between gap-2">
              <p className="font-medium text-slate-900">Membru înregistrat</p>
              <p className="text-sm text-slate-600">{joined}</p>
            </li>
          )}
          {entries.length === 0 && !joined && <li className="text-slate-500">Nicio schimbare de status.</li>}
        </ol>
      )}
    </div>
  );
}
