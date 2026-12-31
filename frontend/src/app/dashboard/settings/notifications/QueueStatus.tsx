import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';

type Counts = { pending: number; processing: number; failed: number };

export function QueueStatus() {
  const [counts, setCounts] = useState<Counts>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function refresh() {
    setBusy(true);
    try {
      const response = await api.get<Counts>('/settings/notification-queue');
      if (!response.data) throw new Error();
      setCounts(response.data);
      setError(false);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, []);
  return <section className="rounded-xl border border-line bg-surface px-4 py-3 text-sm">
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <strong>Coada de livrare</strong>
      <button type="button" className="ml-auto flex items-center gap-1 text-brand-ink sm:order-last"
        onClick={refresh} disabled={busy}><RefreshCw size={15} className={busy ? 'animate-spin' : ''}/> Actualizează</button>
      {error ? <span role="alert">Starea nu este disponibilă.</span> : counts &&
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-ink-soft" aria-live="polite">
          <span><b>{counts.pending}</b> în așteptare</span>
          <span><b>{counts.processing}</b> în curs sau la reîncercare</span>
          <span className={counts.failed ? 'font-semibold text-red-700' : ''}><b>{counts.failed}</b> eșuate în 7 zile</span>
        </div>}
    </div>
    {!!counts?.failed && <p className="mt-2 text-ink-soft">După 5 încercări, trimiterea se oprește. Verificați configurarea serviciilor de livrare.</p>}
  </section>;
}
