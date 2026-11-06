'use client';

import { FormEvent, MouseEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { publicApi } from '@/lib/publicApi';
import { useWebOtp } from '@/lib/webOtp';
import VerificationCodeNotice, { SpamHint, codeDelivery as deliveryOf, type CodeDelivery } from '@/components/public/VerificationCodeNotice';
import AccentRule from '@/components/ui/AccentRule';
import CertificateChildFields, { inputClass, knownGenderOf, type ChildForm } from '@/components/public/CertificateChildFields';

type CertificateType = 'sunday_school' | 'sunday_school_initial';

const steps = ['Tipul', 'Contact', 'Detalii', 'Verificare'];
/** Siblings in one request; the server allows the same number. */
const maxChildren = 5;

export default function PublicCertificateRequestPage() {
  const [step, setStep] = useState(0);
  const [certificateType, setCertificateType] = useState<CertificateType | null>(null);
  const [channel, setChannel] = useState<'email' | 'phone'>('phone');
  const [contact, setContact] = useState('');
  const [code, setCode] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [verificationToken, setVerificationToken] = useState('');
  const [childNames, setChildNames] = useState<string[]>([]);
  const [childGenders, setChildGenders] = useState<Record<string, 'M' | 'F'>>({});
  const [cooldown, setCooldown] = useState(0);
  const [applicantName, setApplicantName] = useState('');
  const nextChildKey = useRef(1);
  const newChild = (childName = ''): ChildForm => ({
    key: nextChildKey.current++,
    childName,
    schoolName: '',
    className: '',
    childGender: '',
    grades: [{ date: '', grade: '' }],
    schoolEdited: false,
  });
  const [children, setChildren] = useState<ChildForm[]>(() => [newChild()]);
  const [privacyNoticeAccepted, setPrivacyNoticeAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [codeDelivery, setCodeDelivery] = useState<CodeDelivery>('sent');
  const [references, setReferences] = useState<number[] | null>(null);

  useWebOtp(channel === 'phone' && Boolean(challengeId) && !verificationToken, setCode);

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const isWithGrades = certificateType === 'sunday_school';
  const updateChild = (key: number, patch: Partial<ChildForm>) =>
    setChildren(previous => previous.map(child => child.key === key ? { ...child, ...patch } : child));
  const namedChildren = new Set(children.map(child => child.childName.trim().toLocaleLowerCase('ro-RO')));
  const familyChildrenNotAdded = childNames.filter(name => !namedChildren.has(name.trim().toLocaleLowerCase('ro-RO')));

  const requestCode = async (event?: FormEvent<HTMLFormElement> | MouseEvent<HTMLButtonElement>) => {
    event?.preventDefault();
    setError('');
    setLoading(true);
    try {
      const response = await publicApi.sendCertificateVerificationCode({ channel, contact });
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

  const confirmCode = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const response = await publicApi.verifyCertificateContact({ challengeId, code });
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Codul nu este corect. Verificați și încercați din nou.');
      }
      setVerificationToken(response.data.verificationToken);
      setChildNames(response.data.prefill.childNames ?? []);
      setChildGenders(response.data.prefill.childGenders ?? {});
      setApplicantName(response.data.prefill.applicantName);
      setChildren([newChild(response.data.prefill.childName)]);
      setStep(2);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Nu am putut verifica acest cod.');
    } finally {
      setLoading(false);
    }
  };

  const prefillSchool = async (key: number, childName: string) => {
    const requestedChild = childName.trim();
    if (requestedChild.length < 2 || !verificationToken) return;
    if (children.find(child => child.key === key)?.schoolEdited) return;
    try {
      const response = await publicApi.getCertificateSchoolPrefill({
        verificationToken,
        childName: requestedChild,
      });
      if (response.success && response.data?.schoolName) {
        const schoolName = response.data.schoolName;
        setChildren(previous => previous.map(child =>
          child.key === key && !child.schoolEdited && child.childName.trim() === requestedChild
            ? { ...child, schoolName }
            : child));
      }
    } catch {
      // School prefill is optional; manual entry remains available.
    }
  };

  const addChild = () => {
    if (children.length < maxChildren) setChildren(previous => [...previous, newChild()]);
  };

  /** Every child of the family not yet in the request, up to the limit, school filled where known. */
  const addFamilyChildren = () => {
    const room = maxChildren - children.filter(child => child.childName.trim()).length;
    const added = familyChildrenNotAdded.slice(0, Math.max(0, room)).map(name => newChild(name));
    setChildren(previous => [...previous.filter(child => child.childName.trim()), ...added].slice(0, maxChildren));
    added.forEach(child => void prefillSchoolFor(child));
  };

  const prefillSchoolFor = async (child: ChildForm) => {
    if (!verificationToken || child.childName.trim().length < 2) return;
    try {
      const response = await publicApi.getCertificateSchoolPrefill({ verificationToken, childName: child.childName.trim() });
      if (response.success && response.data?.schoolName) {
        const schoolName = response.data.schoolName;
        setChildren(previous => previous.map(other =>
          other.key === child.key && !other.schoolEdited ? { ...other, schoolName } : other));
      }
    } catch {
      // Optional, as above.
    }
  };

  const submitRequest = async () => {
    if (!certificateType || !verificationToken || !privacyNoticeAccepted) return;
    setError('');
    setLoading(true);
    try {
      const response = await publicApi.submitPublicCertificateRequest({
        verificationToken,
        certificateType,
        applicantName,
        children: children.map(child => ({
          childName: child.childName,
          schoolName: child.schoolName,
          className: child.className,
          childGender: knownGenderOf(child.childName, childGenders) ?? (child.childGender || undefined),
          ...(isWithGrades ? { grades: child.grades } : {}),
        })),
        privacyNoticeAccepted,
      });
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Cererea nu a putut fi trimisă. Încercați din nou.');
      }
      setReferences(response.data.references ?? [response.data.reference]);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Cererea nu a putut fi trimisă.');
    } finally {
      setLoading(false);
    }
  };

  const goToDetails = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    const names = children.map(child => child.childName.trim().toLocaleLowerCase('ro-RO'));
    const repeated = children.find((child, index) => names.indexOf(names[index]) !== index);
    if (repeated) {
      setError(`${repeated.childName.trim()} apare de mai multe ori. Eliminați una dintre fișe.`);
      return;
    }
    setStep(3);
  };

  const stepTitle = ['Ce adeverință vă trebuie?', 'Unde trimitem codul?', 'Pentru cine este adeverința?', 'Verificați înainte de trimitere'][step];

  if (references !== null) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-10 sm:py-16">
        <section className="mx-auto max-w-xl rounded-3xl bg-white p-7 text-center shadow-xl shadow-slate-200/70 sm:p-10">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl text-emerald-700" aria-hidden="true">✓</div>
          <p className="mb-2 text-sm font-semibold uppercase tracking-wider text-emerald-700">Cerere trimisă</p>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900">Mulțumim!</h1>
          <p className="mt-4 text-lg leading-7 text-slate-600">
            Echipa bisericii va verifica datele înainte să emită adeverința și vă va contacta dacă are nevoie de informații.
          </p>
          {references.length === 1 ? (
            <p className="mt-6 rounded-2xl bg-slate-50 px-5 py-4 text-slate-700">
              Numărul de referință: <strong className="font-bold text-slate-950">#{references[0]}</strong>
            </p>
          ) : (
            <ul className="mt-6 space-y-2 rounded-2xl bg-slate-50 px-5 py-4 text-left text-slate-700">
              {references.map((reference, index) => (
                <li key={reference}>
                  {children[index]?.childName.trim() || `Copilul ${index + 1}`}: <strong className="font-bold text-slate-950">#{reference}</strong>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-sm text-slate-500">
            {references.length === 1 ? 'Păstrați acest număr pentru eventuale întrebări.' : 'Fiecare copil are cererea lui. Păstrați aceste numere pentru eventuale întrebări.'}
          </p>
          <Link href="/" className="mt-8 inline-flex min-h-12 items-center justify-center rounded-xl bg-brand px-6 font-semibold text-white transition hover:bg-brand-deep focus:outline-none focus:ring-4 focus:ring-brand-200">
            Înapoi la pagina principală
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-brand-100 via-slate-50 to-slate-100 px-4 py-7 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="mb-6 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-slate-600 transition hover:text-brand-deep focus:outline-none focus:ring-2 focus:ring-focus">
          <span aria-hidden="true">←</span> Pagina principală
        </Link>

        <section className="overflow-hidden rounded-3xl bg-white shadow-xl shadow-slate-300/50">
          <header className="bg-slate-950 px-6 py-7 text-white sm:px-10 sm:py-9">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand-200">Cerere online · fără cont</p>
            <h1 className="font-display mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Solicită o adeverință</h1>
            <AccentRule className="mt-4" />
            <p className="mt-3 max-w-xl leading-6 text-slate-300">
              Completează câțiva pași simpli. Durează doar câteva minute, iar noi te contactăm dacă avem întrebări.
            </p>
            <div className="mt-8 grid grid-cols-4 gap-2" aria-label={`Pasul ${step + 1} din 4`}>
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
              <p className="text-sm font-semibold text-brand-ink">PASUL {step + 1} DIN 4</p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{stepTitle}</h2>
            </div>

            {error && (
              <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                {error}
              </div>
            )}

            {step === 0 && (
              <div className="space-y-4">
                <p className="mb-5 text-slate-600">Alegeți varianta potrivită. Nu sunteți sigur(ă)? Puteți reveni și schimba alegerea.</p>
                <button
                  type="button"
                  onClick={() => setCertificateType('sunday_school_initial')}
                  aria-pressed={certificateType === 'sunday_school_initial'}
                  className={`flex min-h-28 w-full items-start gap-4 rounded-2xl border-2 p-5 text-left transition focus:outline-none focus:ring-4 focus:ring-brand-100 ${certificateType === 'sunday_school_initial' ? 'border-brand bg-brand-50' : 'border-slate-200 hover:border-brand-300 hover:bg-slate-50'}`}
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-2xl" aria-hidden="true">📄</span>
                  <span>
                    <span className="block text-lg font-bold text-slate-900">Adeverință pentru școală</span>
                    <span className="mt-1 block leading-6 text-slate-600">Fără note — confirmă participarea copilului la Școala Duminicală.</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setCertificateType('sunday_school')}
                  aria-pressed={certificateType === 'sunday_school'}
                  className={`flex min-h-28 w-full items-start gap-4 rounded-2xl border-2 p-5 text-left transition focus:outline-none focus:ring-4 focus:ring-brand-100 ${certificateType === 'sunday_school' ? 'border-brand bg-brand-50' : 'border-slate-200 hover:border-brand-300 hover:bg-slate-50'}`}
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-2xl" aria-hidden="true">✏️</span>
                  <span>
                    <span className="block text-lg font-bold text-slate-900">Adeverință pentru școală</span>
                    <span className="mt-1 block leading-6 text-slate-600">Cu note — adaugă notele și datele la care au fost obținute.</span>
                  </span>
                </button>
                <div className="mt-7 flex justify-end">
                  <button type="button" disabled={!certificateType} onClick={() => setStep(1)} className="min-h-12 w-full rounded-xl bg-brand px-7 font-semibold text-white transition hover:bg-brand-deep disabled:cursor-not-allowed disabled:bg-slate-300 sm:w-auto">
                    Continuă <span aria-hidden="true">→</span>
                  </button>
                </div>
              </div>
            )}

            {step === 1 && (
              <div>
                <p className="mb-5 leading-6 text-slate-600">Trimitem un cod scurt pentru a confirma că poți primi mesaje la această adresă sau la acest număr.</p>
                <div className="mb-6 grid grid-cols-2 gap-3" role="group" aria-label="Alege metoda de contact">
                  {(['phone', 'email'] as const).map(method => (
                    <button key={method} type="button" onClick={() => { setChannel(method); setChallengeId(''); setCode(''); setVerificationToken(''); }}
                      aria-pressed={channel === method}
                      className={`min-h-12 rounded-xl border-2 px-4 font-semibold transition focus:outline-none focus:ring-4 focus:ring-brand-100 ${channel === method ? 'border-brand bg-brand-50 text-brand-ink' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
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
                      <input id="contact" type={channel === 'phone' ? 'tel' : 'email'} autoComplete={channel === 'phone' ? 'tel' : 'email'}
                        inputMode={channel === 'phone' ? 'tel' : 'email'} value={contact} onChange={event => { setContact(event.target.value); setChallengeId(''); setCode(''); setVerificationToken(''); }}
                        required maxLength={254} placeholder={channel === 'phone' ? '07xx xxx xxx' : 'nume@exemplu.ro'} className={inputClass} />
                      {channel === 'phone' && <p className="mt-2 text-sm text-slate-500">Poți scrie numărul cu sau fără spații.</p>}
                    </div>

                    {!challengeId && <SpamHint channel={channel} />}

                    {challengeId && (
                      <div className="rounded-2xl border border-brand-200 bg-brand-50 p-5">
                        <VerificationCodeNotice delivery={codeDelivery} channel={channel} />
                        <label htmlFor="verification-code" className="mb-2 mt-4 block font-semibold text-slate-800">Cod de verificare</label>
                        <input id="verification-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
                          value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} required
                          placeholder="••••••" className={`${inputClass} text-center text-2xl tracking-[0.5em]`} />
                        <button type="button" disabled={cooldown > 0 || loading} onClick={requestCode}
                          className="mt-3 min-h-10 text-sm font-semibold text-brand-ink underline decoration-brand-300 underline-offset-4 disabled:text-slate-400 disabled:no-underline">
                          {cooldown > 0 ? `Poți cere din nou în ${cooldown} sec.` : 'Nu ai primit codul? Trimite-l din nou'}
                        </button>
                      </div>
                    )}

                    <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-between">
                      <button type="button" onClick={() => setStep(0)} className="min-h-12 rounded-xl px-5 font-semibold text-slate-600 hover:bg-slate-100">← Înapoi</button>
                      <button type="submit" disabled={loading || (challengeId ? code.length !== 6 : cooldown > 0)}
                        className="min-h-12 rounded-xl bg-brand px-7 font-semibold text-white transition hover:bg-brand-deep disabled:cursor-wait disabled:bg-brand-300">
                        {loading ? 'Se verifică…' : challengeId ? 'Confirmă codul' : cooldown > 0 ? `Trimite codul în ${cooldown} sec.` : 'Trimite codul'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5" role="status">
                    <p className="font-bold text-emerald-900">Contact verificat ✓</p>
                    <p className="mt-1 text-sm text-emerald-800">Codul a confirmat că poți primi mesaje la datele introduse.</p>
                    <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                      <button type="button" onClick={() => { setVerificationToken(''); setChallengeId(''); setCode(''); }} className="min-h-12 rounded-xl px-5 font-semibold text-slate-600 hover:bg-white">Schimbă datele</button>
                      <button type="button" onClick={() => setStep(2)} className="min-h-12 rounded-xl bg-brand px-7 font-semibold text-white hover:bg-brand-deep">Continuă →</button>
                    </div>
                  </div>
                )}
                <p className="mt-6 text-xs leading-5 text-slate-500">Codul expiră după 10 minute și nu ține loc de verificare a identității.</p>
              </div>
            )}

            {step === 2 && (
              <form onSubmit={goToDetails} className="space-y-5">
                <p className="mb-5 leading-6 text-slate-600">Selectați copilul din listă dacă apare sau introduceți numele manual. Pentru mai mulți copii, adăugați câte o fișă pentru fiecare (cel mult {maxChildren}). Personalul bisericii va verifica ulterior legătura cu familia.</p>
                <div>
                  <label htmlFor="applicantName" className="mb-2 block font-semibold text-slate-800">Numele părintelui sau tutorelui (opțional)</label>
                  <input id="applicantName" type="text" value={applicantName} onChange={event => setApplicantName(event.target.value)}
                    minLength={2} maxLength={255} autoComplete="name" placeholder="Nume și prenume" className={inputClass} />
                </div>

                {familyChildrenNotAdded.length > 0 && children.filter(child => child.childName.trim()).length < maxChildren && childNames.length > 1 && (
                  <div className="flex flex-col gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm leading-5 text-brand-deep">
                      În evidență apar și: <strong>{familyChildrenNotAdded.join(', ')}</strong>.
                    </p>
                    <button type="button" onClick={addFamilyChildren}
                      className="min-h-11 shrink-0 rounded-xl border border-brand-300 bg-white px-4 text-sm font-semibold text-brand-ink hover:bg-brand-100">
                      Adaugă-i în cerere
                    </button>
                  </div>
                )}

                {children.map((child, index) => (
                  <CertificateChildFields
                    key={child.key}
                    child={child}
                    index={index}
                    total={children.length}
                    withGrades={isWithGrades}
                    suggestions={childNames}
                    knownGender={knownGenderOf(child.childName, childGenders)}
                    onChange={patch => updateChild(child.key, patch)}
                    onNameBlur={childName => void prefillSchool(child.key, childName)}
                    onRemove={children.length > 1 ? () => setChildren(previous => previous.filter(other => other.key !== child.key)) : undefined}
                  />
                ))}

                {children.length < maxChildren ? (
                  <button type="button" onClick={addChild}
                    className="min-h-12 w-full rounded-xl border-2 border-dashed border-slate-300 px-4 font-semibold text-slate-700 hover:border-brand-300 hover:bg-slate-50">
                    + Adaugă încă un copil
                  </button>
                ) : (
                  <p className="text-sm text-slate-600">Puteți cere adeverințe pentru cel mult {maxChildren} copii într-o cerere. Pentru alții, trimiteți încă o cerere.</p>
                )}

                <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-between">
                  <button type="button" onClick={() => setStep(1)} className="min-h-12 rounded-xl px-5 font-semibold text-slate-600 hover:bg-slate-100">← Înapoi</button>
                  <button type="submit" disabled={!verificationToken} className="min-h-12 rounded-xl bg-brand px-7 font-semibold text-white hover:bg-brand-deep disabled:bg-slate-300">Verifică cererea →</button>
                </div>
              </form>
            )}

            {step === 3 && (
              <div>
                <p className="mb-5 leading-6 text-slate-600">Aruncați o privire peste cerere. O puteți modifica înainte de trimitere.</p>
                <dl className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200">
                  {[
                    ['Tipul adeverinței', isWithGrades ? 'Pentru școală · cu note' : 'Pentru școală · fără note'],
                    ...(applicantName.trim() ? [['Părinte / tutore', applicantName]] : []),
                    ['Contact verificat', `${channel === 'phone' ? 'Telefon' : 'Email'} · ${contact}`],
                  ].map(([label, value]) => (
                    <div key={label} className="grid grid-cols-1 gap-1 bg-white px-4 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4 sm:px-5">
                      <dt className="text-sm font-medium text-slate-500">{label}</dt>
                      <dd className="break-words font-semibold text-slate-900">{value}</dd>
                    </div>
                  ))}
                </dl>
                {children.length > 1 && (
                  <p className="mt-5 font-semibold text-slate-900">{children.length} adeverințe, câte una pentru fiecare copil:</p>
                )}
                {children.map((child, index) => (
                  <dl key={child.key} aria-label={children.length > 1 ? `Copilul ${index + 1}` : 'Copilul'}
                    className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200">
                    {[
                      ['Copil', child.childName],
                      ['Băiat / fată', (knownGenderOf(child.childName, childGenders) ?? child.childGender) === 'F' ? 'Fată' : 'Băiat'],
                      ['Școală', child.schoolName],
                      ['Clasa', child.className],
                    ].map(([label, value]) => (
                      <div key={label} className="grid grid-cols-1 gap-1 bg-white px-4 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4 sm:px-5">
                        <dt className="text-sm font-medium text-slate-500">{label}</dt>
                        <dd className="break-words font-semibold text-slate-900">{value}</dd>
                      </div>
                    ))}
                    {isWithGrades && (
                      <div className="bg-white px-4 py-3 sm:px-5">
                        <dt className="text-sm font-medium text-slate-500">Note</dt>
                        <dd className="mt-2 space-y-1">
                          {child.grades.map((grade, gradeIndex) => (
                            <p key={gradeIndex} className="font-semibold text-slate-900">
                              {new Date(`${grade.date}T00:00:00`).toLocaleDateString('ro-RO')} · {grade.grade}
                            </p>
                          ))}
                        </dd>
                      </div>
                    )}
                  </dl>
                ))}

                <div className="mt-5 rounded-2xl border border-brand-200 bg-brand-50 p-4 text-sm leading-6 text-brand-deep">
                  <strong>Ce urmează?</strong> Personalul bisericii va verifica manual datele și legătura cu familia înainte de emiterea adeverinței. Confirmarea telefonului sau emailului nu reprezintă verificarea identității.
                </div>
                <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4 text-sm leading-6 text-slate-700 hover:bg-slate-50">
                  <input type="checkbox" checked={privacyNoticeAccepted} onChange={event => setPrivacyNoticeAccepted(event.target.checked)}
                    className="mt-1 h-5 w-5 shrink-0 accent-focus" />
                  <span>Am citit <Link href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink underline underline-offset-2">Politica de confidențialitate</Link> și sunt de acord ca datele de mai sus să fie folosite pentru procesarea acestei cereri.</span>
                </label>

                <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                  <button type="button" onClick={() => setStep(2)} className="min-h-12 rounded-xl px-5 font-semibold text-slate-600 hover:bg-slate-100">← Modifică detaliile</button>
                  <button type="button" onClick={submitRequest} disabled={loading || !privacyNoticeAccepted}
                    className="min-h-12 rounded-xl bg-brand px-7 font-semibold text-white transition hover:bg-brand-deep disabled:cursor-not-allowed disabled:bg-slate-300">
                    {loading ? 'Se trimite cererea…' : children.length > 1 ? `Trimite cele ${children.length} cereri` : 'Trimite cererea'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
        <p className="mx-auto mt-5 max-w-2xl px-2 text-center text-xs leading-5 text-slate-500">
          Trimiteți doar informațiile necesare acestei cereri. Dacă aveți nevoie de ajutor, contactați secretariatul bisericii.
        </p>
      </div>
    </main>
  );
}
