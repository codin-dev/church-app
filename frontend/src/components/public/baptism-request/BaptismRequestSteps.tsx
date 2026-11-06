'use client';

import Link from 'next/link';
import { normalizePhoneNumber } from '@/lib/phoneValidator';
import { formatDateParts, inputClass, labelClass } from '@/components/public/registration/registrationForm';
import { DatePartsInput, Hint, ReviewCard, SectionTitle, TextField, TickBox } from '@/components/public/registration/FormControls';
import { BaptismRequestForm, addressLine } from './baptismRequestForm';

export interface StepProps {
  form: BaptismRequestForm;
  update: (patch: Partial<BaptismRequestForm>) => void;
}

export function PersonStep({ form, update }: StepProps) {
  return (
    <div className="space-y-6">
      <Hint>Scrie numele exact cum apare în buletin.</Hint>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <TextField id="baptism-last-name" label="Nume de familie" value={form.lastName} onChange={lastName => update({ lastName })}
          autoComplete="family-name" placeholder="ex. Popescu" />
        <TextField id="baptism-first-name" label="Prenume" value={form.firstName} onChange={firstName => update({ firstName })}
          autoComplete="given-name" placeholder="ex. Maria" />
      </div>
      <DatePartsInput id="baptism-birth-date" legend="Data nașterii" value={form.birthDate} onChange={birthDate => update({ birthDate })} />
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <TextField id="baptism-birth-place" label="Localitatea nașterii" value={form.birthPlace}
          onChange={birthPlace => update({ birthPlace })} placeholder="ex. Localitatea Exemplu" />
        <TextField id="baptism-birth-county" label="Județul nașterii" value={form.birthCounty}
          onChange={birthCounty => update({ birthCounty })} placeholder="ex. Județul Exemplu"
          hint="Dacă te-ai născut în altă țară, scrie numele țării." />
      </div>
    </div>
  );
}

export function ContactStep({ form, update }: StepProps) {
  const tidyPhone = () => {
    const normalized = form.phone.trim() ? normalizePhoneNumber(form.phone) : null;
    if (normalized) update({ phone: normalized });
  };
  const small = (id: string, label: string, key: 'streetNo' | 'blockNo' | 'stairway' | 'floor' | 'apartmentNo') => (
    <div>
      <label htmlFor={id} className={labelClass}>{label}</label>
      <input id={id} type="text" maxLength={20} value={form[key]} onChange={event => update({ [key]: event.target.value })} className={inputClass} />
    </div>
  );

  return (
    <div className="space-y-8">
      <div className="space-y-5">
        <SectionTitle>Date de contact</SectionTitle>
        <Hint>Te sunăm ca să stabilim împreună cursurile de pregătire și data botezului.</Hint>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <TextField id="baptism-phone" label="Telefon mobil" type="tel" inputMode="tel" autoComplete="tel" value={form.phone}
            onChange={phone => update({ phone })} onBlur={tidyPhone} placeholder="07xx xxx xxx" maxLength={30}
            hint="Pentru un număr din străinătate, scrie și prefixul țării (ex. +44)." />
          <TextField id="baptism-email" label="Email (opțional)" type="email" inputMode="email" autoComplete="email" value={form.email}
            onChange={email => update({ email })} placeholder="nume@exemplu.ro" maxLength={254}
            hint="Dacă îl completezi, primești pe email confirmarea cererii." />
        </div>
      </div>

      <div className="space-y-5 border-t border-slate-200 pt-7">
        <SectionTitle>Adresa de domiciliu</SectionTitle>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <TextField id="baptism-city" label="Localitatea" value={form.city} onChange={city => update({ city })}
            autoComplete="address-level2" placeholder="ex. Localitatea Exemplu" />
          <TextField id="baptism-street" label="Strada" value={form.street} onChange={street => update({ street })}
            autoComplete="address-line1" placeholder="ex. Calea București" />
        </div>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {small('baptism-street-no', 'Nr.', 'streetNo')}
          {small('baptism-block-no', 'Bloc', 'blockNo')}
          {small('baptism-stairway', 'Scara', 'stairway')}
          {small('baptism-floor', 'Etaj', 'floor')}
          {small('baptism-apartment-no', 'Ap.', 'apartmentNo')}
        </div>
        <p className="text-sm text-slate-500">Dacă locuiești la casă, lasă goale Bloc, Scara, Etaj și Ap.</p>
      </div>
    </div>
  );
}

export function PreparationStep({ form, update }: StepProps) {
  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-brand-200 bg-brand-50 p-5 leading-7 text-brand-deep">
        <p className="font-bold">Înainte de botez urmează cursurile de pregătire (cateheză).</p>
        <p className="mt-2">
          La ele afli ce înseamnă botezul și ce angajament îți iei înaintea lui Dumnezeu. După ce trimiți cererea,
          cineva din conducerea bisericii te sună ca să stabiliți împreună programul cursurilor și data botezului.
        </p>
      </div>
      <DatePartsInput id="baptism-preferred-date" legend="Ai o dată dorită pentru botez? (opțional)" value={form.preferredDate}
        onChange={preferredDate => update({ preferredDate })} yearPlaceholder={`ex. ${new Date().getFullYear() + 1}`}
        hint="Dacă nu ai o preferință, lasă câmpurile goale. Data se stabilește oricum împreună cu biserica." />
    </div>
  );
}

export function ReviewStep({ form, update, goTo }: StepProps & { goTo: (step: number) => void }) {
  return (
    <div className="space-y-4">
      <p className="mb-2 leading-6 text-slate-600">Uită-te peste date. Dacă ceva nu e corect, apasă „Modifică”.</p>
      <ReviewCard title="Despre tine" onEdit={() => goTo(0)} rows={[
        ['Nume și prenume', `${form.lastName} ${form.firstName}`.trim()],
        ['Data nașterii', formatDateParts(form.birthDate)],
        ['Locul nașterii', [form.birthPlace.trim(), form.birthCounty.trim()].filter(Boolean).join(', jud. ')],
      ]} />
      <ReviewCard title="Contact și adresă" onEdit={() => goTo(1)} rows={[
        ['Telefon mobil', form.phone],
        ['Email', form.email],
        ['Adresa', [addressLine(form), form.city.trim()].filter(Boolean).join(', ')],
      ]} />
      <ReviewCard title="Botez" onEdit={() => goTo(2)} rows={[
        ['Data dorită', formatDateParts(form.preferredDate) || 'Se stabilește împreună cu biserica'],
      ]} />

      <div className="pt-3">
        <label htmlFor="baptism-notes" className={labelClass}>Vrei să ne mai spui ceva? (opțional)</label>
        <textarea id="baptism-notes" rows={3} maxLength={2000} value={form.notes} onChange={event => update({ notes: event.target.value })}
          className={inputClass} placeholder="ex. cum ai ajuns la biserică, când poți participa la cursuri…" />
      </div>

      <div className="space-y-3 pt-3">
        <TickBox id="baptism-consent" checked={form.consentAccepted} onChange={consentAccepted => update({ consentAccepted })}>
          Sunt de acord ca biserica să folosească aceste date pentru cererea mea de botez.
        </TickBox>
        <p className="text-sm leading-6 text-slate-500">
          Datele sunt folosite doar pentru cererea de botez și ca să te contactăm despre cursurile de pregătire. Mai multe
          găsești în{' '}
          <Link href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink underline underline-offset-2">
            Politica de confidențialitate
          </Link>.
        </p>
      </div>
    </div>
  );
}
