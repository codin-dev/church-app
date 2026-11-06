'use client';

import { AlertTriangle } from 'lucide-react';
import type { AccessChange, PastorInfo } from '@/lib/letterApi';
import { useLeaderWords } from '@/hooks/useLeaderWords';

export const formatMoment = (iso: string) =>
  new Date(iso).toLocaleString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const formatDay = (iso: string) => new Date(iso).toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** The pastors, each with who gave them the role; one who gave it to themselves is shown in red */
export function PastorsList({ pastors }: { pastors: PastorInfo[] }) {
  const leader = useLeaderWords();
  return (
    <ul className="mt-3 divide-y divide-violet-100 rounded-xl border border-violet-200 bg-surface">
      {pastors.map(p => (
        <li key={p.userId} className={`px-4 py-3 ${p.selfAssigned ? 'bg-red-50' : ''}`}>
          <p className="font-medium text-slate-900">{p.name}</p>
          {p.selfAssigned ? (
            <p className="mt-0.5 flex items-center gap-1.5 text-sm font-medium text-red-800">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              Și-a dat singur rolul de {leader.title}{p.assignedAt && ` pe ${formatDay(p.assignedAt)}`}
            </p>
          ) : (
            <p className="text-xs text-slate-500">
              {p.assignedByName
                ? `Rol de ${leader.title} dat de ${p.assignedByName}`
                : p.givenOnClaim
                  ? `Rol de ${leader.title} dat automat la crearea contului, pe baza poziției din biserică`
                  : `Rol de ${leader.title} fără autor înregistrat`}
              {p.assignedAt && ` pe ${formatDay(p.assignedAt)}`}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function changeText(c: AccessChange): string {
  const actor = c.actorName ?? 'Cineva';
  const letter = c.letterNumber ? ` la scrisoarea ${c.letterNumber}` : c.letterId ? ' la o ciornă' : '';
  switch (c.action) {
    case 'reader_added': return `${actor} a dat drept de citire${letter}: ${c.targetName ?? 'membru șters'}`;
    case 'reader_removed': return `${actor} a retras dreptul de citire${letter}: ${c.targetName ?? 'membru șters'}`;
    case 'type_marked': return `${actor} a făcut confidențial tipul „${c.letterTypeName ?? 'șters'}”`;
    case 'type_unmarked': return `${actor} a scos confidențialitatea tipului „${c.letterTypeName ?? 'șters'}”`;
  }
}

/** Who changed the access to confidential letters, newest first */
export function AccessHistory({ history }: { history: AccessChange[] }) {
  if (history.length === 0) return <p className="mt-2 text-sm text-slate-500">Nicio schimbare încă.</p>;
  return (
    <ul className="mt-2 space-y-1 text-sm text-slate-700">
      {history.map((c, i) => (
        <li key={i}><span className="text-slate-500">{formatMoment(c.at)}</span> · {changeText(c)}</li>
      ))}
    </ul>
  );
}
