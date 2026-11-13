'use client';

import { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { pushApi } from '@/lib/api/push';
import { disablePush, enablePush, isPushSupported, syncExistingSubscription } from '@/lib/pwa/push';
import { isAppleMobile, isStandaloneDisplay } from '@/lib/pwa/installPrompt';

type State = 'loading' | 'hidden' | 'needs-install' | 'denied' | 'enabled' | 'disabled';

/** Profile section: turn notifications on or off for this device. Hidden where they can't work. */
export function PushNotificationsSection() {
  const [state, setState] = useState<State>('loading');
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!isPushSupported()) {
        // iPhone / iPad allow notifications only for an app added to the home screen.
        if (!cancelled) setState(isAppleMobile() && !isStandaloneDisplay() ? 'needs-install' : 'hidden');
        return;
      }
      try {
        const key = (await pushApi.getPublicKey()).data?.publicKey ?? null;
        if (cancelled) return;
        if (!key) return setState('hidden');
        setPublicKey(key);
        if (Notification.permission === 'denied') return setState('denied');
        const subscribed = await syncExistingSubscription();
        if (!cancelled) setState(subscribed ? 'enabled' : 'disabled');
      } catch {
        if (!cancelled) setState('hidden');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (state === 'loading' || state === 'hidden') return null;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch {
      setError('Nu am reușit. Încercați din nou peste câteva momente.');
    } finally {
      setBusy(false);
    }
  };

  const handleEnable = () => run(async () => {
    const permission = await enablePush(publicKey!);
    setState(permission === 'granted' ? 'enabled' : permission === 'denied' ? 'denied' : 'disabled');
  });

  const handleDisable = () => run(async () => {
    await disablePush();
    setState('disabled');
  });

  const handleTest = () => run(async () => {
    const result = await pushApi.sendTest();
    setNotice(result.data?.sent ? 'Notificarea de test a fost trimisă.' : 'Notificarea nu a putut fi livrată pe acest dispozitiv.');
  });

  return (
    <div className="mb-8 border-t pt-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Notificări pe acest dispozitiv</h2>
          <p className="text-sm text-slate-600 mt-1">
            {state === 'enabled'
              ? 'Notificările sunt pornite pe acest dispozitiv.'
              : 'Primiți pe acest dispozitiv anunțurile bisericii, cererile noi și programările.'}
          </p>
        </div>
        {state === 'disabled' && (
          <button
            type="button"
            onClick={handleEnable}
            disabled={busy}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep transition disabled:opacity-50 min-h-12"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {busy ? 'Se pornesc...' : 'Pornește notificările'}
          </button>
        )}
        {state === 'enabled' && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleTest}
              disabled={busy}
              className="px-4 py-2 bg-surface border border-line-strong text-slate-800 rounded-xl hover:bg-slate-50 transition disabled:opacity-50 min-h-12"
            >
              Trimite o notificare de test
            </button>
            <button
              type="button"
              onClick={handleDisable}
              disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2 bg-surface border border-line-strong text-slate-800 rounded-xl hover:bg-slate-50 transition disabled:opacity-50 min-h-12"
            >
              <BellOff className="h-4 w-4" aria-hidden="true" />
              Oprește
            </button>
          </div>
        )}
      </div>

      {state === 'needs-install' && (
        <p className="mt-4 rounded-lg bg-brand-50 p-3 text-sm text-brand-ink">
          Pe iPhone și iPad, notificările merg doar după ce instalați aplicația: apăsați „Instalează” sus,
          apoi deschideți aplicația de pe ecranul principal și reveniți aici.
        </p>
      )}
      {state === 'denied' && (
        <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Notificările sunt blocate pentru acest site. Le puteți permite din setările browserului sau ale telefonului,
          apoi reîncărcați pagina.
        </p>
      )}
      {notice && <p role="status" className="mt-4 text-sm text-green-800">{notice}</p>}
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
    </div>
  );
}
