import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { confirmAction } from '@/components/feedback/feedback';
import { api } from '@/lib/api';

type Review = {
  id: string; token: string; channel: string; suffix: string;
  uncertain: boolean; time: string; retryable: boolean;
};
type Counts = { pending: number; processing: number; failed: number; review: Review[] };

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
  async function resolve(item: Review, retry: boolean) {
    const prompt = retry
      ? 'Furnizorul a confirmat că nu a acceptat mesajul? Dacă nu aveți confirmarea, anulați pentru a evita o dublură.'
      : 'Închideți cazul fără retrimitere? Mesajul va fi eliminat din coadă.';
    const confirmed = await confirmAction(
      retry ? 'Confirmați refuzul furnizorului' : 'Închideți cazul?',
      prompt, retry ? 'Confirm refuzul și reîncerc' : 'Închide fără retrimitere', true,
    );
    if (!confirmed) return;
    setBusy(true);
    try {
      await api.post('/settings/notification-queue/resolve', {
        token: item.token, decision: retry ? 'confirmed_rejected' : 'close',
      });
      await refresh();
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
          <span className={counts.failed ? 'font-semibold text-red-700' : ''}><b>{counts.failed}</b> de verificat</span>
        </div>}
    </div>
    {!!counts?.failed && <details className="mt-3 border-t border-line pt-3">
      <summary className="cursor-pointer font-semibold text-brand-ink">Verifică livrările oprite</summary>
      <p className="my-2 text-ink-soft">
        Dacă răspunsul lipsește, mesajul poate fi deja trimis. Verificați istoricul la furnizor.
        Reluați trimiterea numai după confirmarea refuzului. Mesajele expirate nu pot fi retrimise.
      </p>
      {counts.review.map(item => <div key={item.token}
        className="flex flex-wrap items-center gap-3 border-t border-line py-3">
        <div className="mr-auto">
          <strong>{item.channel.toUpperCase()} #{item.id}{item.suffix && ' · ••••' + item.suffix}</strong>
          <div className="text-xs text-ink-soft">{new Date(item.time).toLocaleString('ro-RO')}</div>
        </div>
        <span>{item.uncertain ? 'Fără confirmare' : 'Livrare eșuată'}{!item.retryable && ' · Expirat'}</span>
        <button type="button" disabled={busy} onClick={() => resolve(item, false)}
          className="rounded-lg border border-line px-3 py-2">Închide fără retrimitere</button>
        {item.retryable && <button type="button" disabled={busy} onClick={() => resolve(item, true)}
          className="rounded-lg border border-line px-3 py-2 text-brand-ink">Refuz confirmat · Reîncearcă</button>}
      </div>)}
      {counts.failed > counts.review.length && <p>Se afișează primele {counts.review.length} cazuri.</p>}
    </details>}
  </section>;
}
