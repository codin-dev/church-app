'use client';

import { FormEvent, KeyboardEvent, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { certificateApi } from '@/lib/certificateApi';
import { memberApi } from '@/lib/memberApi';
import { useAuth } from '@/contexts/AuthContext';
import { Member } from '@/types';
import { normalizeForSearch } from '@/lib/stringUtils';
import { ArrowUpRight, FileText, PenLine, School, type LucideIcon } from 'lucide-react';
import { CERTIFICATE_STAFF_PERMISSIONS, hasAnyPermission } from '@/lib/access';
import { knownGenderOf } from '@/components/public/CertificateChildFields';

type CertificateType = 'membership' | 'transfer' | 'sunday_school' | 'sunday_school_initial';
type Grade = { date: string; grade: string };

const steps = ['Tipul', 'Detalii', 'Verificare'];
const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-focus focus:ring-4 focus:ring-brand-100';
const certificateOptions: Array<{
  type: CertificateType;
  title: string;
  description: string;
  icon: LucideIcon;
}> = [
  {
    type: 'membership',
    title: 'Confirmare de membru',
    description: 'Dovedește calitatea de membru al bisericii.',
    icon: FileText,
  },
  {
    type: 'transfer',
    title: 'Transfer la altă biserică',
    description: 'Solicită documentele necesare transferului.',
    icon: ArrowUpRight,
  },
  {
    type: 'sunday_school_initial',
    title: 'Adeverință pentru școală',
    description: 'Confirmă participarea copilului la Școala Duminicală.',
    icon: School,
  },
  {
    type: 'sunday_school',
    title: 'Adeverință pentru școală cu note',
    description: 'Include notele și datele la care au fost obținute.',
    icon: PenLine,
  },
];

const certificateLabels: Record<CertificateType, string> = {
  membership: 'Confirmare de membru',
  transfer: 'Transfer la altă biserică',
  sunday_school: 'Școală Duminicală (cu note)',
  sunday_school_initial: 'Școală Duminicală (fără note)',
};

function formatDateInRomanian(isoDate: string): string {
  const months = [
    'Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie',
    'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie',
  ];
  const [year, month, day] = isoDate.split('-').map(Number);
  return `${day} ${months[month - 1]} ${year}`;
}

export default function RequestCertificatePage() {
  const { loading: authLoading, hasPermission } = useAuth();
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [memberLoading, setMemberLoading] = useState(true);
  const [members, setMembers] = useState<Member[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [memberSuggestionsOpen, setMemberSuggestionsOpen] = useState(false);
  const [childNames, setChildNames] = useState<string[]>([]);
  const [childGenders, setChildGenders] = useState<Record<string, 'M' | 'F'>>({});
  const [childNamesLoading, setChildNamesLoading] = useState(false);
  const [childSuggestionsOpen, setChildSuggestionsOpen] = useState(false);
  const [highlightedChildIndex, setHighlightedChildIndex] = useState(-1);
  const [profileMemberName, setProfileMemberName] = useState('');
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [formData, setFormData] = useState({
    memberId: '',
    certificateType: 'membership' as CertificateType,
    transferToChurch: '',
    childName: '',
    schoolName: '',
    className: '',
    /** Asked only when the child's records don't say */
    childGender: '' as '' | 'M' | 'F',
    grades: [{ date: '', grade: '10' }] as Grade[],
  });

  const canSelectOthers = hasAnyPermission(hasPermission, CERTIFICATE_STAFF_PERMISSIONS);

  const filteredMembers = useMemo(() => {
    if (!searchTerm.trim()) return members.slice(0, 20);
    return members
      .filter(member => normalizeForSearch(member.full_name).includes(normalizeForSearch(searchTerm)))
      .slice(0, 20);
  }, [members, searchTerm]);

  const matchingChildNames = useMemo(() => childNames.filter(childName =>
    childName.toLocaleLowerCase().includes(formData.childName.trim().toLocaleLowerCase())
  ), [childNames, formData.childName]);

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;

    const initialize = async () => {
      setMemberLoading(true);
      setError('');
      try {
        if (canSelectOthers) {
          const response = await memberApi.getAll({
            limit: 1000,
            isRegistered: true,
            memberStatus: 'active',
          });
          if (!response.success || !response.data) {
            throw new Error('Nu am putut încărca lista membrilor.');
          }
          if (cancelled) return;

          setMembers(response.data.members);
          const memberIdFromUrl = new URLSearchParams(window.location.search).get('memberId');
          if (memberIdFromUrl && /^\d+$/.test(memberIdFromUrl)) {
            setFormData(previous => ({ ...previous, memberId: memberIdFromUrl }));
            const selectedMember = response.data.members.find(
              member => member.id.toString() === memberIdFromUrl
            );
            if (selectedMember) setSearchTerm(selectedMember.full_name);
          }
        } else {
          const response = await memberApi.getProfile();
          if (!response.success || !response.data) {
            throw new Error('Nu am putut încărca profilul tău de membru.');
          }
          if (cancelled) return;

          setFormData(previous => ({ ...previous, memberId: response.data!.id.toString() }));
          setProfileMemberName(response.data.fullName);
        }
      } catch (initializationError) {
        if (!cancelled) {
          setError(initializationError instanceof Error
            ? initializationError.message
            : 'Nu am putut încărca datele necesare.');
        }
      } finally {
        if (!cancelled) setMemberLoading(false);
      }
    };

    void initialize();
    return () => {
      cancelled = true;
    };
  }, [authLoading, canSelectOthers]);

  useEffect(() => {
    if (!formData.memberId) {
      setChildNames([]);
      setChildSuggestionsOpen(false);
      setChildNamesLoading(false);
      return;
    }

    let cancelled = false;
    setChildNamesLoading(true);
    setChildNames([]);
    setChildSuggestionsOpen(false);

    const loadChildNames = async () => {
      try {
        const response = await memberApi.getCertificateChildNames(Number(formData.memberId));
        if (!cancelled) {
          setChildNames(response.success ? response.data?.childNames ?? [] : []);
          setChildGenders(response.success ? response.data?.childGenders ?? {} : {});
        }
      } catch {
        if (!cancelled) setChildNames([]);
      } finally {
        if (!cancelled) setChildNamesLoading(false);
      }
    };

    void loadChildNames();
    return () => {
      cancelled = true;
    };
  }, [formData.memberId]);

  const selectedMember = members.find(member => member.id.toString() === formData.memberId);
  const memberName = selectedMember?.full_name || profileMemberName ||
    (formData.memberId ? `Membru selectat (#${formData.memberId})` : '');
  const selectedCertificate = certificateOptions.find(
    option => option.type === formData.certificateType
  );

  const knownChildGender = knownGenderOf(formData.childName, childGenders);
  const childGender = knownChildGender ?? (formData.childGender || undefined);

  const selectChildName = (childName: string) => {
    setFormData(previous => ({ ...previous, childName }));
    setChildSuggestionsOpen(false);
  };

  const handleChildNameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setChildSuggestionsOpen(false);
    } else if (event.key === 'ArrowDown' && matchingChildNames.length > 0) {
      event.preventDefault();
      setChildSuggestionsOpen(true);
      setHighlightedChildIndex(index => Math.min(index + 1, matchingChildNames.length - 1));
    } else if (event.key === 'ArrowUp' && matchingChildNames.length > 0) {
      event.preventDefault();
      setChildSuggestionsOpen(true);
      setHighlightedChildIndex(index => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && childSuggestionsOpen && matchingChildNames.length > 0) {
      event.preventDefault();
      selectChildName(matchingChildNames[Math.max(highlightedChildIndex, 0)]);
    }
  };

  const continueToDetails = () => {
    setError('');
    if (memberLoading || !formData.memberId) {
      setError(canSelectOthers
        ? 'Selectează membrul pentru care faci cererea.'
        : 'Profilul de membru nu este disponibil. Reîncarcă pagina și încearcă din nou.');
      return;
    }
    if (!selectedCertificate) {
      setError('Alege tipul adeverinței.');
      return;
    }
    setStep(1);
  };

  const continueToReview = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setStep(2);
  };

  const handleSubmit = async () => {
    if (!formData.memberId) return;
    setLoading(true);
    setError('');

    try {
      let additionalData: Record<string, unknown> | undefined;

      if (formData.certificateType === 'transfer') {
        additionalData = { transferToChurch: formData.transferToChurch };
      } else if (formData.certificateType === 'sunday_school') {
        additionalData = {
          childName: formData.childName,
          schoolName: formData.schoolName,
          className: formData.className,
          childGender,
          grades: formData.grades.map(grade => ({
            date: formatDateInRomanian(grade.date),
            grade: grade.grade,
          })),
        };
      } else if (formData.certificateType === 'sunday_school_initial') {
        additionalData = {
          childName: formData.childName,
          schoolName: formData.schoolName,
          className: formData.className,
          childGender,
        };
      }

      await certificateApi.createRequest(
        Number(formData.memberId),
        formData.certificateType,
        additionalData
      );
      setSubmitted(true);
    } catch (submitError) {
      setError(submitError instanceof Error
        ? submitError.message
        : 'Cererea nu a putut fi trimisă. Încearcă din nou.');
    } finally {
      setLoading(false);
    }
  };

  const addGrade = () => {
    setFormData(previous => ({
      ...previous,
      grades: [...previous.grades, { date: '', grade: '10' }],
    }));
  };

  const removeGrade = (index: number) => {
    setFormData(previous => ({
      ...previous,
      grades: previous.grades.filter((_, gradeIndex) => gradeIndex !== index),
    }));
  };

  const updateGrade = (index: number, field: keyof Grade, value: string) => {
    setFormData(previous => ({
      ...previous,
      grades: previous.grades.map((grade, gradeIndex) =>
        gradeIndex === index ? { ...grade, [field]: value } : grade
      ),
    }));
  };

  if (submitted) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-10 sm:py-16">
        <section className="mx-auto max-w-xl rounded-3xl bg-white p-7 text-center shadow-xl shadow-slate-200/70 sm:p-10">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl text-emerald-700" aria-hidden="true">✓</div>
          <p className="mb-2 text-sm font-semibold uppercase tracking-wider text-emerald-700">Cerere trimisă</p>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">Mulțumim!</h1>
          <p className="mt-4 text-lg leading-7 text-slate-600">
            Cererea ta a fost trimisă. O poți urmări din contul tău.
          </p>
          <Link href="/dashboard/requests" className="mt-8 inline-flex min-h-12 items-center justify-center rounded-xl bg-brand px-6 font-semibold text-white transition hover:bg-brand-deep focus:outline-none focus:ring-4 focus:ring-brand-200">
            Vezi cererile mele
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-brand-100 via-slate-50 to-slate-100 px-4 py-7 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link href="/dashboard/requests" className="mb-6 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-slate-600 transition hover:text-brand-deep focus:outline-none focus:ring-2 focus:ring-focus">
          <span aria-hidden="true">←</span> Cererile mele
        </Link>

        <section className="overflow-hidden rounded-3xl bg-white shadow-xl shadow-slate-300/50">
          <header className="bg-slate-950 px-6 py-7 text-white sm:px-10 sm:py-9">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand-200">Cerere online · cont autentificat</p>
            <h1 className="font-display mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Solicită o adeverință</h1>
            <p className="mt-3 max-w-xl leading-6 text-slate-300">
              Completează câțiva pași simpli. Datele contului tău sunt deja asociate cererii.
            </p>
            <div className="mt-8 grid grid-cols-3 gap-2" aria-label={`Pasul ${step + 1} din 3`}>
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
              <p className="text-sm font-semibold text-brand-ink">PASUL {step + 1} DIN 3</p>
              {step === 0 && canSelectOthers && (
                <div className="mt-5">
                  <label htmlFor="member-search" className="mb-2 block font-semibold text-slate-800">
                    Pentru cine soliciți adeverința?
                  </label>
                  <div className="relative">
                    <input
                      id="member-search"
                      type="text"
                      value={searchTerm}
                      onChange={event => {
                        setSearchTerm(event.target.value);
                        setFormData(previous => ({ ...previous, memberId: '', childName: '', schoolName: '' }));
                        setMemberSuggestionsOpen(true);
                      }}
                      onFocus={() => setMemberSuggestionsOpen(true)}
                      onBlur={() => window.setTimeout(() => setMemberSuggestionsOpen(false), 100)}
                      placeholder={memberLoading ? 'Se încarcă membrii…' : 'Caută după nume…'}
                      disabled={memberLoading}
                      autoComplete="off"
                      className={inputClass}
                    />
                    {memberSuggestionsOpen && !memberLoading && filteredMembers.length > 0 && (
                      <div className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                        {filteredMembers.map(member => (
                          <button
                            key={member.id}
                            type="button"
                            onMouseDown={event => event.preventDefault()}
                            onClick={() => {
                              setFormData(previous => ({
                                ...previous,
                                memberId: member.id.toString(),
                                childName: '',
                                schoolName: '',
                              }));
                              setSearchTerm(member.full_name);
                              setMemberSuggestionsOpen(false);
                            }}
                            className="w-full border-b px-4 py-3 text-left last:border-b-0 hover:bg-brand-50"
                          >
                            <span className="block font-medium text-slate-900">{member.full_name}</span>
                            <span className="text-sm text-slate-500">{member.email || member.phone_number || 'Fără email/telefon'}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {formData.memberId && (
                    <p className="mt-2 text-sm font-medium text-emerald-700">✓ Membru selectat: {memberName}</p>
                  )}
                  {!formData.memberId && searchTerm && !filteredMembers.length && (
                    <p className="mt-2 text-sm text-slate-500">Nu s-au găsit membri. Încearcă alt nume.</p>
                  )}
                </div>
              )}
              <h2 className={`${step === 0 && canSelectOthers ? 'mt-6' : 'mt-1'} text-2xl font-bold tracking-tight text-slate-900`}>
                {['Ce adeverință îți trebuie?', 'Completează detaliile', 'Verifică cererea'][step]}
              </h2>
            </div>

            {error && (
              <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                {error}
              </div>
            )}

            {step === 0 && (
              <div className="space-y-4">
                <p className="mb-5 text-slate-600">Alege varianta potrivită. Poți reveni și schimba alegerea înainte să trimiți cererea.</p>
                <div className="space-y-3" role="group" aria-label="Tipul adeverinței">
                  {certificateOptions.map(option => (
                    <button
                      key={option.type}
                      type="button"
                      onClick={() => setFormData(previous => ({ ...previous, certificateType: option.type }))}
                      aria-pressed={formData.certificateType === option.type}
                      className={`flex min-h-24 w-full items-start gap-4 rounded-2xl border-2 p-5 text-left transition focus:outline-none focus:ring-4 focus:ring-brand-100 ${formData.certificateType === option.type ? 'border-brand bg-brand-50' : 'border-slate-200 hover:border-brand-300 hover:bg-slate-50'}`}
                    >
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-brand-ink" aria-hidden="true"><option.icon className="h-6 w-6" /></span>
                      <span>
                        <span className="block text-lg font-bold text-slate-900">{option.title}</span>
                        <span className="mt-1 block leading-6 text-slate-600">{option.description}</span>
                      </span>
                    </button>
                  ))}
                </div>

                {!canSelectOthers && (
                  <div className="rounded-2xl bg-slate-50 px-5 py-4">
                    <p className="text-sm font-semibold text-slate-500">Cerere pentru</p>
                    <p className="mt-1 font-bold text-slate-900">
                      {memberLoading ? 'Se încarcă profilul…' : memberName}
                    </p>
                  </div>
                )}

                <div className="flex justify-end pt-3">
                  <button
                    type="button"
                    disabled={memberLoading || !formData.memberId}
                    onClick={continueToDetails}
                    className="min-h-12 w-full rounded-xl bg-brand px-7 font-semibold text-white transition hover:bg-brand-deep disabled:cursor-not-allowed disabled:bg-slate-300 sm:w-auto"
                  >
                    Continuă <span aria-hidden="true">→</span>
                  </button>
                </div>
              </div>
            )}

            {step === 1 && (
              <form onSubmit={continueToReview} className="space-y-5">
                <div className="rounded-xl bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-ink">
                  {selectedCertificate?.title}
                </div>

                {formData.certificateType === 'membership' && (
                  <p className="leading-6 text-slate-600">
                    Nu sunt necesare alte detalii. Verifică cererea înainte de trimitere.
                  </p>
                )}

                {formData.certificateType === 'transfer' && (
                  <div>
                    <label htmlFor="transfer-church" className="mb-2 block font-semibold text-slate-800">
                      Biserica la care se transferă membrul
                    </label>
                    <input
                      id="transfer-church"
                      type="text"
                      value={formData.transferToChurch}
                      onChange={event => setFormData(previous => ({ ...previous, transferToChurch: event.target.value }))}
                      required
                      minLength={2}
                      maxLength={255}
                      placeholder="De exemplu: Biserica Speranța din Cluj-Napoca"
                      className={inputClass}
                    />
                  </div>
                )}

                {(formData.certificateType === 'sunday_school' || formData.certificateType === 'sunday_school_initial') && (
                  <>
                    <p className="leading-6 text-slate-600">Completează detaliile copilului pentru care este solicitată adeverința.</p>
                    <div>
                      <label htmlFor="child-name" className="mb-2 block font-semibold text-slate-800">Numele copilului</label>
                      <div className="relative">
                        <input
                          id="child-name"
                          type="text"
                          role="combobox"
                          aria-autocomplete="list"
                          aria-haspopup="listbox"
                          aria-expanded={childSuggestionsOpen && matchingChildNames.length > 0}
                          aria-controls={childSuggestionsOpen && matchingChildNames.length > 0 ? 'child-name-options' : undefined}
                          aria-activedescendant={
                            childSuggestionsOpen && highlightedChildIndex >= 0 && matchingChildNames[highlightedChildIndex]
                              ? `child-name-option-${highlightedChildIndex}`
                              : undefined
                          }
                          aria-describedby="child-name-hint"
                          value={formData.childName}
                          onChange={event => {
                            setFormData(previous => ({ ...previous, childName: event.target.value }));
                            setHighlightedChildIndex(-1);
                            setChildSuggestionsOpen(true);
                          }}
                          onFocus={() => {
                            setHighlightedChildIndex(-1);
                            setChildSuggestionsOpen(matchingChildNames.length > 0);
                          }}
                          onBlur={() => setChildSuggestionsOpen(false)}
                          onKeyDown={handleChildNameKeyDown}
                          required
                          minLength={2}
                          maxLength={255}
                          autoComplete="off"
                          placeholder="Nume și prenume"
                          className={`${inputClass} ${childNames.length > 0 ? 'pr-12' : ''}`}
                        />
                        {childNames.length > 0 && (
                          <button
                            type="button"
                            aria-label={childSuggestionsOpen ? 'Ascunde lista copiilor' : 'Afișează lista copiilor'}
                            aria-expanded={childSuggestionsOpen}
                            aria-controls={childSuggestionsOpen && matchingChildNames.length > 0 ? 'child-name-options' : undefined}
                            onMouseDown={event => event.preventDefault()}
                            onClick={() => {
                              setHighlightedChildIndex(-1);
                              setChildSuggestionsOpen(open => !open);
                            }}
                            className="absolute right-1 top-1 flex h-12 w-12 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus:ring-2 focus:ring-focus"
                          >
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 20 20"
                              fill="currentColor"
                              className={`h-5 w-5 transition-transform ${childSuggestionsOpen ? 'rotate-180' : ''}`}
                            >
                              <path fillRule="evenodd" d="M5.22 7.47a.75.75 0 0 1 1.06 0L10 11.19l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 8.53a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
                            </svg>
                          </button>
                        )}
                        {childSuggestionsOpen && childNames.length > 0 && (
                          matchingChildNames.length > 0 ? (
                            <ul
                              id="child-name-options"
                              role="listbox"
                              className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
                            >
                              {matchingChildNames.map((childName, index) => (
                                <li key={childName} role="presentation">
                                  <button
                                    id={`child-name-option-${index}`}
                                    type="button"
                                    role="option"
                                    aria-selected={index === highlightedChildIndex}
                                    onMouseDown={event => event.preventDefault()}
                                    onClick={() => selectChildName(childName)}
                                    className={`w-full px-4 py-3 text-left text-slate-900 hover:bg-brand-50 ${
                                      index === highlightedChildIndex ? 'bg-brand-50' : ''
                                    }`}
                                  >
                                    {childName}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p
                              role="status"
                              className="absolute z-10 mt-1 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 shadow-lg"
                            >
                              Nicio sugestie. Poți introduce numele copilului manual.
                            </p>
                          )
                        )}
                      </div>
                      <p id="child-name-hint" className="mt-2 text-sm text-slate-600">
                        {childNamesLoading
                          ? 'Se încarcă lista copiilor…'
                          : childNames.length > 0
                            ? 'Selectează un nume din listă sau introdu-l manual.'
                            : 'Introdu numele copilului manual.'}
                      </p>
                    </div>
                    {!knownChildGender && (
                      <fieldset>
                        <legend className="mb-2 block font-semibold text-slate-800">Copilul este</legend>
                        <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
                          {([['M', 'Băiat'], ['F', 'Fată']] as const).map(([value, text]) => (
                            <label key={value}
                              className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border px-4 font-semibold transition focus-within:ring-4 focus-within:ring-brand-100 ${
                                formData.childGender === value ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                              }`}>
                              <input type="radio" name="child-gender" value={value} checked={formData.childGender === value}
                                onChange={() => setFormData(previous => ({ ...previous, childGender: value }))} required className="sr-only" />
                              {text}
                            </label>
                          ))}
                        </div>
                        <p className="mt-2 text-sm text-slate-600">Ca adeverința să fie scrisă corect (elev sau elevă).</p>
                      </fieldset>
                    )}
                    <div>
                      <label htmlFor="school-name" className="mb-2 block font-semibold text-slate-800">Numele școlii publice</label>
                      <input
                        id="school-name"
                        type="text"
                        value={formData.schoolName}
                        onChange={event => setFormData(previous => ({ ...previous, schoolName: event.target.value }))}
                        required
                        minLength={2}
                        maxLength={255}
                        placeholder="De exemplu: Școala Gimnazială nr. 5"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="class-name" className="mb-2 block font-semibold text-slate-800">Clasa copilului</label>
                      <input
                        id="class-name"
                        type="text"
                        value={formData.className}
                        onChange={event => setFormData(previous => ({ ...previous, className: event.target.value }))}
                        required
                        maxLength={255}
                        placeholder="De exemplu: a V-a B"
                        className={inputClass}
                      />
                    </div>

                    {formData.certificateType === 'sunday_school' && (
                      <div>
                        <div className="mb-3 flex items-center justify-between">
                          <h3 className="font-semibold text-slate-800">Note</h3>
                          <button
                            type="button"
                            onClick={addGrade}
                            className="min-h-10 rounded-xl bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-deep"
                          >
                            + Adaugă notă
                          </button>
                        </div>
                        <div className="space-y-3">
                          {formData.grades.map((grade, index) => (
                            <div key={index} className="flex items-end gap-3">
                              <div className="min-w-0 flex-1">
                                <label htmlFor={`grade-date-${index}`} className="mb-1 block text-sm font-semibold text-slate-800">Data notei</label>
                                <input
                                  id={`grade-date-${index}`}
                                  type="date"
                                  value={grade.date}
                                  onChange={event => updateGrade(index, 'date', event.target.value)}
                                  required
                                  className={inputClass}
                                />
                              </div>
                              <div className="w-28">
                                <label htmlFor={`grade-value-${index}`} className="mb-1 block text-sm font-semibold text-slate-800">Nota</label>
                                <input
                                  id={`grade-value-${index}`}
                                  type="text"
                                  value={grade.grade}
                                  onChange={event => updateGrade(index, 'grade', event.target.value)}
                                  required
                                  maxLength={20}
                                  placeholder="10, FB…"
                                  className={inputClass}
                                />
                              </div>
                              {formData.grades.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeGrade(index)}
                                  aria-label={`Șterge nota ${index + 1}`}
                                  className="mb-1 flex h-12 w-10 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div className="flex flex-col-reverse gap-3 pt-3 sm:flex-row sm:justify-between">
                  <button type="button" onClick={() => { setError(''); setStep(0); }} className="min-h-12 rounded-xl px-5 font-semibold text-slate-600 hover:bg-slate-100">
                    ← Înapoi
                  </button>
                  <button type="submit" className="min-h-12 rounded-xl bg-brand px-7 font-semibold text-white transition hover:bg-brand-deep">
                    Verifică cererea <span aria-hidden="true">→</span>
                  </button>
                </div>
              </form>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <p className="leading-6 text-slate-600">Verifică datele înainte să trimiți cererea.</p>
                <dl className="divide-y divide-slate-200 rounded-2xl border border-slate-200">
                  <div className="px-5 py-4">
                    <dt className="text-sm font-semibold text-slate-500">Tipul adeverinței</dt>
                    <dd className="mt-1 font-semibold text-slate-900">{certificateLabels[formData.certificateType]}</dd>
                  </div>
                  <div className="px-5 py-4">
                    <dt className="text-sm font-semibold text-slate-500">Cerere pentru</dt>
                    <dd className="mt-1 font-semibold text-slate-900">{memberName}</dd>
                  </div>
                  {formData.certificateType === 'transfer' && (
                    <div className="px-5 py-4">
                      <dt className="text-sm font-semibold text-slate-500">Biserica de transfer</dt>
                      <dd className="mt-1 text-slate-900">{formData.transferToChurch}</dd>
                    </div>
                  )}
                  {(formData.certificateType === 'sunday_school' || formData.certificateType === 'sunday_school_initial') && (
                    <>
                      <div className="px-5 py-4">
                        <dt className="text-sm font-semibold text-slate-500">Copil</dt>
                        <dd className="mt-1 text-slate-900">
                          {formData.childName}{childGender ? ` · ${childGender === 'F' ? 'fată' : 'băiat'}` : ''}
                        </dd>
                      </div>
                      <div className="px-5 py-4">
                        <dt className="text-sm font-semibold text-slate-500">Școală și clasă</dt>
                        <dd className="mt-1 text-slate-900">{formData.schoolName} · {formData.className}</dd>
                      </div>
                      {formData.certificateType === 'sunday_school' && (
                        <div className="px-5 py-4">
                          <dt className="text-sm font-semibold text-slate-500">Note</dt>
                          <dd className="mt-1 space-y-1 text-slate-900">
                            {formData.grades.map((grade, index) => (
                              <p key={index}>{formatDateInRomanian(grade.date)} · {grade.grade}</p>
                            ))}
                          </dd>
                        </div>
                      )}
                    </>
                  )}
                </dl>
                <div className="flex flex-col-reverse gap-3 pt-3 sm:flex-row sm:justify-between">
                  <button type="button" onClick={() => { setError(''); setStep(1); }} className="min-h-12 rounded-xl px-5 font-semibold text-slate-600 hover:bg-slate-100">
                    ← Înapoi la detalii
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={loading}
                    className="min-h-12 rounded-xl bg-brand px-7 font-semibold text-white transition hover:bg-brand-deep disabled:cursor-wait disabled:bg-brand-300"
                  >
                    {loading ? 'Se trimite…' : 'Trimite cererea'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
