'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { accountClaimApi } from '@/lib/accountClaimApi';
import { legalApi } from '@/lib/legalApi';
import { publicApi } from '@/lib/publicApi';
import { useWebOtp } from '@/lib/webOtp';
import VerificationCodeNotice, { SpamHint, codeDelivery as deliveryOf, type CodeDelivery } from '@/components/public/VerificationCodeNotice';
import AccentRule from '@/components/ui/AccentRule';
import ClaimEmailFields from '@/components/auth/ClaimEmailFields';

const steps = ['Date de contact', 'Creează contul'];
const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-focus focus:ring-4 focus:ring-brand-100';

export default function ClaimAccountPage() {
  const [step, setStep] = useState(0);
  const [channel, setChannel] = useState<'email' | 'phone'>('phone');
  const [contact, setContact] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [verificationToken, setVerificationToken] = useState('');
  const [accountName, setAccountName] = useState('');
  const [code, setCode] = useState('');
  const [codeDelivery, setCodeDelivery] = useState<CodeDelivery>('sent');
  const [cooldown, setCooldown] = useState(0);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [gdprConsent, setGdprConsent] = useState(false);
  const [privacyVersion, setPrivacyVersion] = useState('');
  const [termsVersion, setTermsVersion] = useState('');
  const [accountEmail, setAccountEmail] = useState('');
  const [needsEmail, setNeedsEmail] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [confirmNewEmail, setConfirmNewEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([legalApi.getPrivacyPolicy(), legalApi.getTermsOfService()])
      .then(([privacyResponse, termsResponse]) => {
        if (privacyResponse.success && privacyResponse.data) {
          setPrivacyVersion(privacyResponse.data.version);
        }
        if (termsResponse.success && termsResponse.data) {
          setTermsVersion(termsResponse.data.version);
        }
      })
      .catch(() => undefined);
  }, []);

  useWebOtp(channel === 'phone' && Boolean(challengeId) && !verificationToken, setCode);

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const requestCode = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    setError('');
    setLoading(true);
    try {
      const response = await publicApi.sendCertificateVerificationCode({
        channel,
        contact,
        purpose: 'account_claim',
      });
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Nu am putut trimite codul. Încercați din nou.');
      }
      setChallengeId(response.data.challengeId);
      setCodeDelivery(deliveryOf(response.data));
      setVerificationToken('');
      setCode('');
      setCooldown(60);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Nu am putut trimite codul.');
    } finally {
      setLoading(false);
    }
  };

  const confirmCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const response = await publicApi.verifyCertificateContact({ challengeId, code });
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Codul nu este corect. Verificați și încercați din nou.');
      }
      try {
        const eligibility = await accountClaimApi.checkEligibility(response.data.verificationToken);
        if (!eligibility.success || !eligibility.data?.eligible) {
          throw new Error(eligibility.message || 'Nu poți activa un cont cu aceste date de contact.');
        }
        setNeedsEmail(Boolean(eligibility.data.needsEmail));
        setAccountName(eligibility.data.name ?? '');
      } catch (eligibilityError) {
        setChallengeId('');
        setCode('');
        setCooldown(0);
        throw eligibilityError;
      }
      setVerificationToken(response.data.verificationToken);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Nu am putut verifica acest cod.');
    } finally {
      setLoading(false);
    }
  };

  const createAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (!gdprConsent) {
      setError('Trebuie să acceptați Politica de Confidențialitate și Termenii și Condițiile.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Parolele nu coincid.');
      return;
    }
    if (password.length < 8) {
      setError('Parola trebuie să aibă minim 8 caractere.');
      return;
    }
    const chosenEmail = needsEmail ? newEmail.trim() : '';
    if (chosenEmail && chosenEmail.toLowerCase() !== confirmNewEmail.trim().toLowerCase()) {
      setError('Cele două adrese de email nu coincid.');
      return;
    }

    setLoading(true);
    try {
      const response = await accountClaimApi.create(verificationToken, password, {
        consentGiven: gdprConsent,
        privacyPolicyVersion: privacyVersion,
        termsVersion,
      }, chosenEmail);
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Contul nu a putut fi activat. Încercați din nou.');
      }
      setAccountEmail(response.data.email);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Contul nu a putut fi activat.');
    } finally {
      setLoading(false);
    }
  };

  const resetContactVerification = (nextChannel: 'email' | 'phone') => {
    setChannel(nextChannel);
    setChallengeId('');
    setVerificationToken('');
    setAccountName('');
    setCode('');
    setCooldown(0);
    setError('');
  };

  if (accountEmail) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-10 sm:py-16">
        <section className="mx-auto max-w-xl rounded-3xl bg-white p-7 text-center shadow-xl shadow-slate-200/70 sm:p-10">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl text-emerald-700" aria-hidden="true">✓</div>
          <p className="mb-2 text-sm font-semibold uppercase tracking-wider text-emerald-700">Cerere trimisă</p>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900">Mulțumim!</h1>
          <p className="mt-4 text-lg leading-7 text-slate-600">
            Cererea de activare a fost trimisă. Vei putea intra în cont după ce secretarul bisericii o aprobă.
          </p>
          <p className="mt-4 text-lg leading-7 text-slate-600">După aprobare, te vei autentifica folosind adresa:</p>
          <p className="mt-5 break-words rounded-2xl bg-slate-50 px-5 py-4 font-bold text-slate-950">{accountEmail}</p>
          {channel === 'phone' && /@temp\.(invalid|church\.ro)$/i.test(accountEmail) && (
            <p className="mt-3 text-sm leading-6 text-slate-600">Te poți autentifica și cu numărul de telefon pe care l-ai confirmat. Dacă vrei să folosești emailul tău, roagă secretariatul bisericii să-l adauge în cont.</p>
          )}
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href="/login" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-brand px-6 font-semibold text-white transition hover:bg-brand-deep focus:outline-none focus:ring-4 focus:ring-brand-200">
              Autentificare
            </Link>
            <Link href="/" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 px-6 font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-brand-100">
              Pagina principală
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const stepTitle = ['Unde trimitem codul?', 'Setează parola contului'][step];

  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-brand-100 via-slate-50 to-slate-100 px-4 py-7 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="mb-6 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-slate-600 transition hover:text-brand-deep focus:outline-none focus:ring-2 focus:ring-focus">
          <span aria-hidden="true">←</span> Pagina principală
        </Link>

        <section className="overflow-hidden rounded-3xl bg-white shadow-xl shadow-slate-300/50">
          <header className="bg-slate-950 px-6 py-7 text-white sm:px-10 sm:py-9">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand-200">Activare online · membri</p>
            <h1 className="font-display mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Activează-ți contul</h1>
            <AccentRule className="mt-4" />
            <p className="mt-3 max-w-xl leading-6 text-slate-300">
              Confirmă emailul sau telefonul înregistrat la biserică, apoi setează parola pentru contul tău.
            </p>
            <div className="mt-8 grid grid-cols-2 gap-3" aria-label={`Pasul ${step + 1} din 2`}>
              {steps.map((label, index) => (
                <div key={label} aria-current={index === step ? 'step' : undefined}>
                  <div className={`h-1.5 rounded-full ${index <= step ? 'bg-brand-300' : 'bg-slate-700'}`} />
                  <p className={`mt-2 text-xs sm:text-sm ${index <= step ? 'font-semibold text-white' : 'text-slate-400'}`}>
                    <span className="hidden sm:inline">{index + 1}. </span>{label}
                  </p>
                </div>
              ))}
            </div>
          </header>

          <div className="px-5 py-7 sm:px-10 sm:py-9">
            <div className="mb-7">
              <p className="text-sm font-semibold text-brand-ink">PASUL {step + 1} DIN 2</p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{stepTitle}</h2>
            </div>

            {error && (
              <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                {error}
              </div>
            )}

            {step === 0 && (
              <div>
                <p className="mb-5 leading-6 text-slate-600">Alege adresa de email sau numărul de telefon pe care l-ai comunicat bisericii. Îți trimitem un cod scurt pentru a confirma că poți primi mesaje la această adresă sau la acest număr.</p>
                <p className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
                  Adresa de email sau numărul de telefon trebuie să fie ale tale și să coincidă exact cu datele din evidența bisericii (pentru membri, cele din cererea de înscriere). Aparținătorii se pot înregistra doar cu emailul sau telefonul propriu trecut în evidență, nu cu cel al unui părinte. Fiecare email și fiecare telefon poate avea un singur cont; dacă al tău e trecut și la altă persoană, contactează secretarul bisericii ori un administrator al site-ului. Dacă datele nu mai sunt actuale sau întâmpini probleme, contactează secretarul bisericii ori un administrator al site-ului.
                </p>
                <div className="mb-6 grid grid-cols-2 gap-3" role="group" aria-label="Alege metoda de contact">
                  {(['phone', 'email'] as const).map(method => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => resetContactVerification(method)}
                      aria-pressed={channel === method}
                      className={`min-h-12 rounded-xl border-2 px-4 font-semibold transition focus:outline-none focus:ring-4 focus:ring-brand-100 ${channel === method ? 'border-brand bg-brand-50 text-brand-ink' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                    >
                      {method === 'phone' ? '☎ Telefon' : '✉ Email'}
                    </button>
                  ))}
                </div>

                {!verificationToken ? (
                  <form onSubmit={challengeId ? confirmCode : requestCode} className="space-y-5">
                    <div>
                      <label htmlFor="contact" className="mb-2 block font-semibold text-slate-800">
                        {channel === 'phone' ? 'Număr de telefon' : 'Adresă de email'}
                      </label>
                      <input
                        id="contact"
                        type={channel === 'phone' ? 'tel' : 'email'}
                        autoComplete={channel === 'phone' ? 'tel' : 'email'}
                        inputMode={channel === 'phone' ? 'tel' : 'email'}
                        value={contact}
                        onChange={event => {
                          setContact(event.target.value);
                          setChallengeId('');
                          setVerificationToken('');
                          setCode('');
                        }}
                        required
                        maxLength={254}
                        placeholder={channel === 'phone' ? '07xx xxx xxx' : 'nume@exemplu.ro'}
                        className={inputClass}
                      />
                      {channel === 'phone' && <p className="mt-2 text-sm text-slate-500">Poți scrie numărul cu sau fără spații.</p>}
                    </div>

                    {!challengeId && <SpamHint channel={channel} />}

                    {challengeId && (
                      <div className="rounded-2xl border border-brand-200 bg-brand-50 p-5">
                        <VerificationCodeNotice delivery={codeDelivery} channel={channel} />
                        {/* The code goes only to a contact the church has on record, and the page cannot say which */}
                        <p className="mt-3 text-sm leading-5 text-brand-ink">
                          Codul ajunge doar la emailul sau numărul de telefon trecut în evidența bisericii. Dacă nu îl primești nici în Spam, contactează secretarul bisericii.
                        </p>
                        <label htmlFor="verification-code" className="mb-2 mt-4 block font-semibold text-slate-800">Cod de verificare</label>
                        <input
                          id="verification-code"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          pattern="[0-9]{6}"
                          maxLength={6}
                          value={code}
                          onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                          required
                          placeholder="••••••"
                          className={`${inputClass} text-center text-2xl tracking-[0.5em]`}
                        />
                        <button
                          type="button"
                          disabled={cooldown > 0 || loading}
                          onClick={() => void requestCode()}
                          className="mt-3 min-h-10 text-sm font-semibold text-brand-ink underline decoration-brand-300 underline-offset-4 disabled:text-slate-400 disabled:no-underline"
                        >
                          {cooldown > 0 ? `Poți cere din nou în ${cooldown} sec.` : 'Nu ai primit codul? Trimite-l din nou'}
                        </button>
                      </div>
                    )}

                    <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
                      <button
                        type="submit"
                        disabled={loading || (challengeId ? code.length !== 6 : cooldown > 0)}
                        className="min-h-12 rounded-xl bg-brand px-7 font-semibold text-white transition hover:bg-brand-deep disabled:cursor-wait disabled:bg-brand-300"
                      >
                        {loading ? 'Se verifică…' : challengeId ? 'Confirmă codul' : cooldown > 0 ? `Trimite codul în ${cooldown} sec.` : 'Trimite codul'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5" role="status">
                    <p className="font-bold text-emerald-900">Contact verificat ✓</p>
                    <p className="mt-1 text-sm text-emerald-800">Poți continua pentru a seta parola contului.</p>
                    <div className="mt-5 flex justify-end">
                      <button type="button" onClick={() => setStep(1)} className="min-h-12 rounded-xl bg-brand px-7 font-semibold text-white hover:bg-brand-deep">
                        Continuă →
                      </button>
                    </div>
                  </div>
                )}
                <p className="mt-6 text-xs leading-5 text-slate-500">Codul expiră după 10 minute. Dacă emailul sau numărul nu mai este actual, contactează secretariatul bisericii.</p>
              </div>
            )}

            {step === 1 && (
              <form onSubmit={createAccount} className="space-y-5">
                <p className="leading-6 text-slate-600">Datele de contact au fost confirmate. Alege o parolă pentru contul tău.</p>
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                  Contact verificat: <strong>{channel === 'phone' ? 'Telefon' : 'Email'} · {contact}</strong>
                </div>
                {accountName && (
                  <p className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
                    Activezi contul pentru: <strong className="text-slate-950">{accountName}</strong>
                  </p>
                )}
                <div>
                  <label htmlFor="password" className="mb-2 block font-semibold text-slate-800">Parolă nouă</label>
                  <input id="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={password} onChange={event => setPassword(event.target.value)} className={inputClass} />
                  <p className="mt-2 text-sm text-slate-500">Parola trebuie să aibă cel puțin 8 caractere.</p>
                </div>
                <div>
                  <label htmlFor="confirm-password" className="mb-2 block font-semibold text-slate-800">Confirmă parola</label>
                  <input id="confirm-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} className={inputClass} />
                </div>
                {needsEmail && (
                  <ClaimEmailFields
                    email={newEmail}
                    confirmEmail={confirmNewEmail}
                    onEmailChange={setNewEmail}
                    onConfirmEmailChange={setConfirmNewEmail}
                    inputClass={inputClass}
                  />
                )}

                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4 text-sm leading-6 text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={gdprConsent}
                    onChange={event => setGdprConsent(event.target.checked)}
                    className="mt-1 h-5 w-5 shrink-0 accent-focus"
                    required
                  />
                  <span>
                    Am citit și accept{' '}
                    <Link href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink underline underline-offset-2">Politica de confidențialitate</Link>
                    {' '}și{' '}
                    <Link href="/terms-of-service" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink underline underline-offset-2">Termenii și Condițiile</Link>.
                  </span>
                </label>

                <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-between">
                  <button type="button" onClick={() => setStep(0)} className="min-h-12 rounded-xl px-5 font-semibold text-slate-600 hover:bg-slate-100">← Înapoi</button>
                  <button type="submit" disabled={loading || !gdprConsent} className="min-h-12 rounded-xl bg-brand px-7 font-semibold text-white transition hover:bg-brand-deep disabled:cursor-not-allowed disabled:bg-slate-300">
                    {loading ? 'Se activează contul…' : 'Activează contul'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
        <p className="mx-auto mt-5 max-w-2xl px-2 text-center text-xs leading-5 text-slate-500">
          Dacă întâmpini probleme la activare, contactează secretariatul bisericii.
        </p>
      </div>
    </main>
  );
}
