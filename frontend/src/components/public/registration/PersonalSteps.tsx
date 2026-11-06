'use client';

import { normalizePhoneNumber } from '@/lib/phoneValidator';
import { useLeaderWords } from '@/hooks/useLeaderWords';
import { RegistrationForm, inputClass, labelClass } from './registrationForm';
import { ChoiceCards, DatePartsInput, Hint, SectionTitle, TextField } from './FormControls';

export interface StepProps {
  form: RegistrationForm;
  update: (patch: Partial<RegistrationForm>) => void;
}

export function PersonStep({ form, update }: StepProps) {
  return (
    <div className="space-y-6">
      <Hint>Scrie numele exact cum apare în buletin.</Hint>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <TextField id="register-last-name" label="Nume de familie" value={form.lastName} onChange={lastName => update({ lastName })}
          autoComplete="family-name" placeholder="ex. Popescu" />
        <TextField id="register-first-name" label="Prenume" value={form.firstName} onChange={firstName => update({ firstName })}
          autoComplete="given-name" placeholder="ex. Maria" />
      </div>
      <DatePartsInput id="register-birth-date" legend="Data nașterii" value={form.birthDate} onChange={birthDate => update({ birthDate })} />
      <ChoiceCards legend="Sunteți" value={form.gender} onChange={gender => update({ gender })}
        options={[{ value: 'M', label: 'Bărbat' }, { value: 'F', label: 'Femeie' }]} />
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
        <Hint>Completează măcar unul dintre ele. Le folosim doar ca să te contactăm despre cerere.</Hint>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <TextField id="register-phone" label="Telefon mobil" type="tel" inputMode="tel" autoComplete="tel" value={form.phone}
            onChange={phone => update({ phone })} onBlur={tidyPhone} placeholder="07xx xxx xxx" maxLength={30}
            hint="Pentru un număr din străinătate, scrie și prefixul țării (ex. +44)." />
          <TextField id="register-email" label="Email" type="email" inputMode="email" autoComplete="email" value={form.email}
            onChange={email => update({ email })} placeholder="nume@exemplu.ro" maxLength={254}
            hint="Dacă îl completezi, primești pe email confirmarea cererii." />
        </div>
      </div>

      <div className="space-y-5 border-t border-slate-200 pt-7">
        <SectionTitle>Adresa de domiciliu</SectionTitle>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <TextField id="register-city" label="Localitatea" value={form.city} onChange={city => update({ city })}
            autoComplete="address-level2" placeholder="ex. Localitatea Exemplu" />
          <TextField id="register-street" label="Strada" value={form.street} onChange={street => update({ street })}
            autoComplete="address-line1" placeholder="ex. Calea București" />
        </div>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {small('register-street-no', 'Nr.', 'streetNo')}
          {small('register-block-no', 'Bloc', 'blockNo')}
          {small('register-stairway', 'Scara', 'stairway')}
          {small('register-floor', 'Etaj', 'floor')}
          {small('register-apartment-no', 'Ap.', 'apartmentNo')}
        </div>
        <p className="text-sm text-slate-500">Dacă locuiești la casă, lasă goale Bloc, Scara, Etaj și Ap.</p>
      </div>
    </div>
  );
}

export function BaptismStep({ form, update }: StepProps) {
  const leader = useLeaderWords();
  return (
    <div className="space-y-6">
      <Hint>Dacă nu îți amintești data exactă, scrie doar anul (și luna, dacă o știi).</Hint>
      <DatePartsInput id="register-baptism-date" legend="Am fost botezat(ă) la data de" value={form.baptismDate}
        onChange={baptismDate => update({ baptismDate })} />
      <TextField id="register-baptised-by" label="De către (cine te-a botezat)" value={form.baptisedBy}
        onChange={baptisedBy => update({ baptisedBy })} placeholder={`ex. ${leader.title} Ion Ionescu`} />
      <TextField id="register-baptism-church" label="În biserica" value={form.baptismChurch}
        onChange={baptismChurch => update({ baptismChurch })} placeholder="ex. Biserica Exemplu, Localitatea Exemplu" />
    </div>
  );
}
