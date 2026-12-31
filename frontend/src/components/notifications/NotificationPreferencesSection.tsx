'use client';

import { useEffect, useState } from 'react';
import { notificationPreferencesApi } from '@/lib/api/notificationPreferences';
import type { NotificationChoices as Choices, NotificationPreferences } from '@/lib/notificationChoices';
import NotificationChoices from './NotificationChoices';
import { DEVICE_PUSH_DENIED_HINT, turnOnPushForThisDevice } from './devicePush';

/** Profile section "Notificări": which channels the person wants, for every announcement of the app. */
export default function NotificationPreferencesSection() {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [choices, setChoices] = useState<Choices | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    notificationPreferencesApi.get()
      .then(found => {
        if (cancelled || !found) return;
        setPrefs(found);
        setChoices({ email: found.email, push: found.push, sms: found.sms });
      })
      .catch(() => { /* the section stays hidden */ });
    return () => { cancelled = true; };
  }, []);

  if (!prefs || !choices) return null;

  const save = async () => {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const saved = await notificationPreferencesApi.save({ ...choices, sms: choices.sms && prefs.hasPhone });
      if (!saved) throw new Error('not saved');
      setPrefs(saved);
      const device = choices.push && !prefs.push ? await turnOnPushForThisDevice() : 'on';
      setNotice(device === 'denied' ? `Preferințele au fost salvate. ${DEVICE_PUSH_DENIED_HINT}` : 'Preferințele au fost salvate.');
    } catch {
      setError('Nu am reușit să salvez. Încercați din nou peste câteva momente.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="notificari" aria-labelledby="notification-preferences-title" className="mb-8 border-t pt-6">
      <h2 id="notification-preferences-title" className="text-xl font-semibold text-slate-900">Notificări</h2>
      <p className="mt-1 mb-4 text-base text-slate-600">Alegeți cum primiți anunțuri despre programări, cereri de aprobat și răspunsuri la cererile din cont.</p>
      <NotificationChoices value={choices} onChange={setChoices} hasPhone={prefs.hasPhone} disabled={busy} />
      <button
        type="button"
        onClick={save}
        disabled={busy}
        className="mt-4 inline-flex min-h-12 items-center justify-center rounded-xl bg-brand px-5 py-2 font-semibold text-white transition hover:bg-brand-deep disabled:opacity-50"
      >
        {busy ? 'Se salvează…' : 'Salvează'}
      </button>
      {notice && <p role="status" className="mt-3 text-base text-green-800">{notice}</p>}
      {error && <p role="alert" className="mt-3 text-base text-red-700">{error}</p>}
    </section>
  );
}
