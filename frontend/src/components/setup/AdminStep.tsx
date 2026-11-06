'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { storeSessionTokens } from '@/lib/authSession';
import { ADMIN_EXISTS_NOTICE, LOGIN_BACK_TO_SETUP, classifyAdminFailure, normalizeSetupCode, setupApi } from '@/lib/setup';
import SetupShell from './SetupShell';
import type { StepProps } from './stepTypes';

const FORM_ID = 'admin-step-form';
const inputClass =
  'block w-full min-h-12 rounded-xl border border-stone-300 bg-white px-4 py-3 text-lg text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-brand focus:ring-2 focus:ring-focus/20';
const labelClass = 'mb-2 block text-base font-medium text-stone-800';

/**
 * The first administrator. The one-time code is checked once (Continue), then the account is created.
 * The code lives only in this component's state: never in the address, storage or a log.
 */
export default function AdminStep({ steps, initialCode }: StepProps) {
  const [phase, setPhase] = useState<'code' | 'account'>('code');
  const [code, setCode] = useState(initialCode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [existing, setExisting] = useState('');
  const sending = useRef(false);
  const alertBox = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  const firstField = useRef<HTMLInputElement>(null);

  // The code may arrive after the first render (the page reads it from the address in an effect)
  useEffect(() => {
    if (initialCode) setCode(initialCode);
  }, [initialCode]);

  useEffect(() => {
    firstField.current?.focus();
  }, [phase, existing]);

  // A validation message takes focus so it is read out and the person sees it
  useEffect(() => {
    if (error) alertBox.current?.focus();
  }, [error]);

  async function submitCode() {
    const normalized = normalizeSetupCode(code);
    if (!normalized) {
      setError('Scrie codul de configurare.');
      return;
    }
    setCode(normalized);
    try {
      const result = await setupApi.verifyCode(normalized);
      if (result.ok && result.data.valid) {
        setPhase('account');
      } else if (result.ok) {
        setError('Codul nu este corect. Verifică-l și încearcă din nou.');
      } else if (result.status === 409) {
        setExisting(ADMIN_EXISTS_NOTICE);
      } else {
        setError(result.message || 'Codul nu a putut fi verificat acum. Încearcă din nou.');
      }
    } catch {
      setError('Nu am putut vorbi cu serverul. Verifică dacă aplicația pornește și încearcă din nou.');
    }
  }

  async function submitAccount() {
    if (password.length < 8) {
      setError('Parola trebuie să aibă cel puțin 8 caractere.');
      return;
    }
    if (password !== confirm) {
      setError('Cele două parole nu sunt la fel.');
      return;
    }
    try {
      const result = await setupApi.createAdmin({ code: normalizeSetupCode(code), email: email.trim(), password });
      if (result.ok) {
        storeSessionTokens(result.data.accessToken, result.data.refreshToken);
        leaving.current = true;
        // A full load: the session is read from the stored tokens and the status from the server
        window.location.assign('/setup');
        return;
      }
      const failure = classifyAdminFailure(result.status, result.message);
      if (failure.kind === 'maybe_created') setExisting(failure.message);
      else {
        if (failure.kind === 'wrong_code') setPhase('code');
        setError(failure.message);
      }
    } catch {
      // The request may have been processed: no automatic retry, the person decides
      setError('Nu am primit răspunsul serverului. Dacă încerci din nou și primești mesajul că administratorul există deja, intră în cont cu adresa și parola alese.');
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      if (phase === 'code') await submitCode();
      else await submitAccount();
    } finally {
      // After a successful sign-up the page is being replaced: the form stays closed
      if (!leaving.current) {
        sending.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <SetupShell step="admin" steps={steps} onContinue={() => undefined} hideContinue={Boolean(existing)} formId={FORM_ID} busy={busy} continueLabel={phase === 'code' ? 'Continuă' : 'Creează contul'}>
      {existing ? (
        <div role="alert" className="space-y-4 text-lg text-stone-800">
          <p>{existing}</p>
          <a href={LOGIN_BACK_TO_SETUP} className="inline-flex min-h-12 items-center rounded-xl border border-stone-300 px-5 font-semibold text-brand-ink underline-offset-2 hover:underline">Mergi la autentificare</a>
        </div>
      ) : (
        <form id={FORM_ID} onSubmit={onSubmit} className="space-y-5">
          {error && (
            <div role="alert" ref={alertBox} tabIndex={-1} className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-base text-red-800 outline-none">{error}</div>
          )}
          {phase === 'code' ? (
            <div>
              <label htmlFor="setup-code" className={labelClass}>Codul de configurare</label>
              <input
                id="setup-code" ref={firstField} value={code} onChange={event => setCode(event.target.value)}
                autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={32} required
                aria-invalid={error ? true : undefined} aria-describedby="setup-code-help" placeholder="K7QM-2XPA" className={`${inputClass} font-mono tracking-wider`}
              />
              <p id="setup-code-help" className="mt-2 text-base text-stone-600">Codul a apărut pe ecran când ai pornit aplicația. Sunt opt litere și cifre, de exemplu K7QM-2XPA.</p>
            </div>
          ) : (
            <>
              <p className="text-lg text-stone-700">Alege adresa de email și parola cu care vei intra în aplicație.</p>
              <div>
                <label htmlFor="admin-email" className={labelClass}>Adresa de email</label>
                <input id="admin-email" ref={firstField} type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="username" maxLength={255} aria-invalid={error ? true : undefined} required className={inputClass} />
              </div>
              <div>
                <label htmlFor="admin-password" className={labelClass}>Parola</label>
                <input id="admin-password" type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={128} required aria-invalid={error ? true : undefined} aria-describedby="admin-password-help" className={inputClass} />
                <p id="admin-password-help" className="mt-2 text-base text-stone-600">Cel puțin 8 caractere.</p>
              </div>
              <div>
                <label htmlFor="admin-confirm" className={labelClass}>Scrie parola încă o dată</label>
                <input id="admin-confirm" type="password" value={confirm} onChange={event => setConfirm(event.target.value)} autoComplete="new-password" maxLength={128} required aria-invalid={error ? true : undefined} className={inputClass} />
              </div>
            </>
          )}
        </form>
      )}
    </SetupShell>
  );
}
