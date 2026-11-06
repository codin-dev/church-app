'use client';

import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { letterApi, type ConfidentialOverview } from '@/lib/letterApi';
import { AccessHistory, PastorsList } from './confidentialLog';
import { useLeaderWords } from '@/hooks/useLeaderWords';

/**
 * Scrisori, for pastors only: who sees confidential letters, and every change to that. Who else may read one letter
 * is decided on that letter's page.
 */
export default function ConfidentialReadersSection() {
  const leader = useLeaderWords();
  const [overview, setOverview] = useState<ConfidentialOverview>({ pastors: [], history: [] });
  const { pastors, history } = overview;
  const selfAssigned = pastors.some(p => p.selfAssigned);
  const [error, setError] = useState('');

  useEffect(() => {
    letterApi.accessOverview()
      .then(r => r.success && r.data && setOverview(r.data))
      .catch(() => setError('Lista nu a putut fi încărcată.'));
  }, []);

  return (
    <details className="mb-5 rounded-2xl border border-violet-200 bg-violet-50/50" open={selfAssigned || undefined}>
      <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 font-medium text-violet-900 sm:px-6">
        <Lock className="h-4 w-4" aria-hidden="true" /> Cine vede scrisorile confidențiale
        {selfAssigned && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">De verificat</span>}
      </summary>
      <div className="border-t border-violet-200 px-4 py-4 sm:px-6">
        <p className="text-sm text-slate-700">
          Doar {leader.thePlural} le văd, le scriu și le emit. Ca să mai dai cuiva una de citit, deschide scrisoarea și alege membrii
          la „Cine mai poate citi această scrisoare”. Administratorul și secretarul nu le văd.
        </p>

        <h3 className="mt-4 text-sm font-semibold text-slate-800">{leader.plural}</h3>
        <PastorsList pastors={pastors} />
        {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}

        <h3 className="mt-5 text-sm font-semibold text-slate-800">Istoric</h3>
        <AccessHistory history={history} />
      </div>
    </details>
  );
}
