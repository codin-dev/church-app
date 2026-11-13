'use client';

import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { notificationPreferencesApi } from '@/lib/api/notificationPreferences';
import type { NotificationChoices as Choices, NotificationPreferences } from '@/lib/notificationChoices';
import NotificationChoices, { NOTIFICATION_SETTINGS_WHERE } from './NotificationChoices';
import { DEVICE_PUSH_DENIED_HINT, turnOnPushForThisDevice } from './devicePush';

type Step = 'hidden' | 'asking' | 'saving' | 'done';

/** Asked once per account (new or existing): how to hear about schedules and announcements. */
export default function NotificationPrompt() {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [choices, setChoices] = useState<Choices>({ email: true, push: true, sms: false });
  const [step, setStep] = useState<Step>('hidden');
  const [deviceHint, setDeviceHint] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    notificationPreferencesApi.get()
      .then(found => {
        if (cancelled || !found || !found.hasMember || found.promptAnswered) return;
        setPrefs(found);
        setChoices({ email: found.email, push: found.push, sms: found.sms && found.hasPhone });
        setStep('asking');
      })
      .catch(() => { /* asked another time */ });
    return () => { cancelled = true; };
  }, []);

  if (step === 'hidden' || !prefs) return null;

  // Both buttons save what is shown, so the question never comes back.
  const answer = async (picked: Choices, turnOnDevice: boolean) => {
    setStep('saving');
    setError('');
    try {
      if (!(await notificationPreferencesApi.save(picked))) throw new Error('not saved');
      if (turnOnDevice && picked.push && (await turnOnPushForThisDevice()) === 'denied') setDeviceHint(DEVICE_PUSH_DENIED_HINT);
      setStep('done');
    } catch {
      setError('Nu am reușit să salvez. Încercați din nou.');
      setStep('asking');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="notification-prompt-title" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-surface p-6 shadow-xl">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-ink">
            <BellRing className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 id="notification-prompt-title" className="text-xl font-semibold text-slate-900">
            {step === 'done' ? 'Am salvat alegerea dumneavoastră' : 'Cum vreți să fiți anunțat când sunteți programat?'}
          </h2>
        </div>
        {step === 'done' ? (
          <>
            {deviceHint && <p className="mb-3 rounded-lg bg-amber-50 p-3 text-base text-amber-900">{deviceHint}</p>}
            <p className="text-lg text-slate-700">{NOTIFICATION_SETTINGS_WHERE}</p>
            <div className="mt-6 flex justify-end">
              <button type="button" autoFocus onClick={() => setStep('hidden')}
                className="inline-flex min-h-12 items-center justify-center rounded-xl bg-brand px-5 py-2 font-semibold text-white transition hover:bg-brand-deep">
                Am înțeles
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mb-4 text-base text-slate-700">Alegeți una sau mai multe variante.</p>
            <NotificationChoices value={choices} onChange={setChoices} hasPhone={prefs.hasPhone} disabled={step === 'saving'} />
            {error && <p role="alert" className="mt-3 text-base text-red-700">{error}</p>}
            <p className="mt-4 text-base text-slate-600">{NOTIFICATION_SETTINGS_WHERE}</p>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" disabled={step === 'saving'} onClick={() => answer({ email: prefs.email, push: prefs.push, sms: prefs.sms }, false)}
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-line-strong bg-surface px-5 py-2 text-slate-800 transition hover:bg-slate-50 disabled:opacity-50">
                Nu acum
              </button>
              <button type="button" autoFocus disabled={step === 'saving'} onClick={() => answer({ ...choices, sms: choices.sms && prefs.hasPhone }, true)}
                className="inline-flex min-h-12 items-center justify-center rounded-xl bg-brand px-5 py-2 font-semibold text-white transition hover:bg-brand-deep disabled:opacity-50">
                {step === 'saving' ? 'Se salvează…' : 'Salvează'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
