'use client';

import { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import { letterApi, type LetterRead } from '@/lib/letterApi';
import { formatMoment } from './confidentialLog';
import { useLeaderWords } from '@/hooks/useLeaderWords';

const ACTION_LABELS: Record<LetterRead['action'], string> = { opened: 'a deschis-o', downloaded: 'a descărcat PDF-ul' };

/** A confidential letter's page, for pastors: everyone who opened or downloaded it, newest first */
export default function LetterReadsSection({ letterId }: { letterId: number }) {
  const leader = useLeaderWords();
  const [reads, setReads] = useState<LetterRead[] | null>(null);

  useEffect(() => {
    letterApi.reads(letterId).then(r => setReads(r.success && r.data ? r.data : [])).catch(() => setReads([]));
  }, [letterId]);

  if (!reads) return null;

  return (
    <section className="mt-6 rounded-2xl border border-violet-200 bg-violet-50/50 p-4 sm:p-5" aria-labelledby="letter-reads">
      <h2 id="letter-reads" className="flex items-center gap-2 font-semibold text-violet-900">
        <Eye className="h-4 w-4" aria-hidden="true" /> Cine a deschis-o
      </h2>
      <p className="mt-1 text-xs text-slate-600">Doar {leader.thePlural} văd această listă. Deschiderile repetate în 10 minute apar o singură dată.</p>
      {reads.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">Nimeni încă.</p>
      ) : (
        <ul className="mt-3 space-y-1 text-sm text-slate-800">
          {reads.map((r, i) => (
            <li key={i}>
              <span className="text-slate-500">{formatMoment(r.at)}</span> · <strong>{r.userName ?? 'Un utilizator șters'}</strong>
              {r.isRecipient && <span className="text-slate-600"> (destinatarul)</span>} {ACTION_LABELS[r.action]}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
