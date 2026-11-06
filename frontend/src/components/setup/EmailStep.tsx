'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { canSkip } from '@/lib/setup';
import { setupAdminApi } from '@/lib/setupAdminApi';
import { emailSettingsApi } from '@/lib/emailSettingsApi';
import { friendlyError, looksLikeEmail } from '@/lib/setupSteps';
import { TextField, linkButtonClass } from './Field';
import SetupShell from './SetupShell';
import StepAlert from './StepAlert';
import type { StepProps } from './stepTypes';
import { settingText } from './useSavedSettings';
import { useStepRunner } from './useStepRunner';

const FORM_ID = 'email-step-form';
const DEFAULTS = { host: 'smtp.gmail.com', port: '587', secure: false, username: '', appPassword: '', senderName: '', senderEmail: '' };

/** Gmail sending: saved with the same endpoint as Settings, then a test message to the administrator's own address. */
export default function EmailStep({ steps, onNavigate, settings, preview }: StepProps) {
  const { busy, error, setError, run, advance } = useStepRunner('email', onNavigate);
  const [form, setForm] = useState(DEFAULTS);
  const [hasPassword, setHasPassword] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [result, setResult] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [saved, setSaved] = useState(false);

  // What the backend has: the saved connection, the administrator's address and the church name for the sender
  useEffect(() => {
    emailSettingsApi.get().then(response => {
      if (!response.data) return;
      const s = response.data;
      setForm({ host: s.host, port: String(s.port), secure: s.secure, username: s.username, appPassword: '', senderName: s.senderName, senderEmail: s.senderEmail });
      setHasPassword(s.appPasswordConfigured);
      setSaved(s.appPasswordConfigured);
    }).catch(() => undefined);
    setupAdminApi.me().then(me => { if (me.ok && me.data?.email) setAdminEmail(me.data.email); }).catch(() => undefined);
  }, []);

  const churchName = settingText(settings, 'church_name');
  useEffect(() => {
    if (churchName) setForm(previous => (previous.senderName ? previous : { ...previous, senderName: churchName }));
  }, [churchName]);

  const set = (key: keyof typeof DEFAULTS) => (value: string) => { setForm(previous => ({ ...previous, [key]: value })); setResult(null); };

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      setResult(null);
      const port = Number(form.port);
      if (!form.username.trim() || !form.senderName.trim() || !(form.senderEmail || form.username).trim()) {
        setError('Completează adresa Gmail, parola de aplicație și numele care apare ca expeditor.');
        return;
      }
      if (!hasPassword && !form.appPassword) {
        setError('Scrie parola de aplicație Gmail.');
        return;
      }
      if (!form.host.trim()) {
        setError('Scrie serverul de email (SMTP), de exemplu smtp.gmail.com.');
        return;
      }
      if (!looksLikeEmail(form.username) || (form.senderEmail && !looksLikeEmail(form.senderEmail))) {
        setError('Una dintre adresele de email nu pare scrisă corect. Verifică-le și încearcă din nou.');
        return;
      }
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        setError('Portul trebuie să fie un număr între 1 și 65535.');
        return;
      }
      try {
        const response = await emailSettingsApi.save({
          host: form.host.trim(), port, secure: form.secure, username: form.username.trim(), appPassword: form.appPassword || undefined,
          senderName: form.senderName.trim(), senderEmail: (form.senderEmail || form.username).trim(),
        });
        setHasPassword(Boolean(response.data?.appPasswordConfigured) || hasPassword);
        setForm(previous => ({ ...previous, appPassword: '' }));
        setSaved(true);
      } catch (failure) {
        setError(friendlyError(failure, 'Setările nu au putut fi salvate. Verifică datele și încearcă din nou.'));
        return;
      }
      if (!adminEmail) {
        setResult({ tone: 'warn', text: 'Setările au fost salvate. Nu am putut afla adresa ta de administrator, așa că nu am trimis emailul de test.' });
        return;
      }
      try {
        const test = await emailSettingsApi.test(adminEmail);
        setResult({ tone: 'ok', text: test.message || `Mesajul de test a fost trimis la ${adminEmail}. Verifică-ți căsuța de email.` });
      } catch (failure) {
        setResult({ tone: 'warn', text: `Setările au fost salvate. ${friendlyError(failure, 'Emailul de test nu a putut fi trimis. Verifică adresa Gmail și parola de aplicație.')} Poți continua și refaci testul mai târziu din Setări.` });
      }
    });
  }

  function skip() {
    void run(async () => { await advance('skipped'); });
  }

  return (
    <SetupShell
      step="email" steps={steps} preview={preview} onContinue={() => void run(async () => { await advance('done'); })} onBack={() => void onNavigate('back')}
      onSkip={canSkip('email') ? skip : undefined} hideContinue={!saved} busy={busy}
    >
      <div className="space-y-5">
        <p className="text-lg text-stone-700">Aplicația trimite emailuri prin Gmail: resetarea parolei, anunțuri, confirmări. Poți sări peste și configurezi mai târziu din Setări.</p>
        <StepAlert message={error} />
        <form id={FORM_ID} onSubmit={onSubmit} className="space-y-5" noValidate>
          <TextField id="email-username" label="Adresa Gmail" type="email" value={form.username} onChange={set('username')} maxLength={255} autoComplete="username" />
          <TextField
            id="email-password" label="Parola de aplicație Gmail" type="password" value={form.appPassword} onChange={set('appPassword')} maxLength={256} autoComplete="new-password"
            placeholder={hasPassword ? 'Salvată. Lasă gol ca să o păstrezi.' : ''}
            hint="Nu este parola obișnuită a contului. Se creează din contul Google, cu verificarea în doi pași pornită. Se păstrează criptată."
          />
          <TextField id="email-sender-name" label="Numele care apare ca expeditor" value={form.senderName} onChange={set('senderName')} maxLength={255} />
          <TextField id="email-sender-email" label="Adresa expeditorului" type="email" value={form.senderEmail} onChange={set('senderEmail')} maxLength={255} placeholder={form.username} hint="Dacă o lași goală, este adresa Gmail." />
          <details className="rounded-2xl border border-stone-200 p-4">
            <summary className="min-h-12 cursor-pointer py-2 text-lg font-semibold text-stone-900">Alt server de email</summary>
            <div className="mt-3 space-y-4">
              <TextField id="email-host" label="Serverul SMTP" value={form.host} onChange={set('host')} maxLength={255} />
              <TextField id="email-port" label="Portul" type="number" value={form.port} onChange={set('port')} />
              <div className="flex min-h-12 items-start gap-3 text-base text-stone-700">
                <input id="email-secure" type="checkbox" checked={form.secure} onChange={event => { setForm(previous => ({ ...previous, secure: event.target.checked })); setResult(null); }} className="mt-1 h-6 w-6 shrink-0 accent-brand" />
                <label htmlFor="email-secure" className="cursor-pointer">Conexiune criptată de la început (de regulă pentru portul 465; lasă nebifat pentru 587)</label>
              </div>
            </div>
          </details>
          <button type="submit" disabled={busy} className={linkButtonClass}>{busy ? 'Se salvează…' : 'Salvează și trimite un email de test'}</button>
        </form>
        {adminEmail && <p className="text-base text-stone-600">Emailul de test pleacă la {adminEmail}.</p>}
        {result && <StepAlert tone={result.tone} message={result.text} />}
      </div>
    </SetupShell>
  );
}
