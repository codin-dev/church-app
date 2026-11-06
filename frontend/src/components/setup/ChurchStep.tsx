'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { refreshChurchIdentity } from '@/hooks/useChurchIdentity';
import { churchLogoSrc } from '@/lib/churchIdentity';
import { setupAdminApi } from '@/lib/setupAdminApi';
import { looksLikeEmail, previewValues } from '@/lib/setupSteps';
import { TextField } from './Field';
import SetupShell from './SetupShell';
import StepAlert from './StepAlert';
import type { StepProps } from './stepTypes';
import { settingText } from './useSavedSettings';
import { useStepRunner } from './useStepRunner';

const FORM_ID = 'church-step-form';
const EMPTY = { name: '', shortName: '', address: '', locality: '', email: '', phone: '' };
const KEYS = { name: 'church_name', shortName: 'church_short_name', address: 'church_address', locality: 'church_locality', email: 'church_email', phone: 'church_phone' } as const;

/** The church's name and contact details. The name is the one thing the backend will not finish without. */
export default function ChurchStep({ steps, onNavigate, settings, reloadSettings }: StepProps) {
  const { busy, error, setError, run, advance } = useStepRunner('church', onNavigate);
  const [values, setValues] = useState(EMPTY);
  const touched = useRef(false);
  const nameField = useRef<HTMLInputElement>(null);

  // What the backend has fills the form once; later keystrokes are the person's own
  useEffect(() => {
    if (!settings || touched.current) return;
    setValues({
      name: settingText(settings, KEYS.name), shortName: settingText(settings, KEYS.shortName), address: settingText(settings, KEYS.address),
      locality: settingText(settings, KEYS.locality), email: settingText(settings, KEYS.email), phone: settingText(settings, KEYS.phone),
    });
  }, [settings]);

  const set = (key: keyof typeof EMPTY) => (value: string) => {
    touched.current = true; // a late answer from the backend must not overwrite what is typed
    setValues(previous => ({ ...previous, [key]: value }));
  };

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (!settings) return;
      if (!values.name.trim()) {
        setError('Scrie numele bisericii.');
        nameField.current?.focus();
        return;
      }
      if (values.email.trim() && !looksLikeEmail(values.email)) {
        setError('Emailul bisericii nu pare scris corect. Verifică-l sau lasă câmpul gol.');
        return;
      }
      const body: Record<string, string> = {};
      (Object.keys(KEYS) as Array<keyof typeof KEYS>).forEach(key => { body[KEYS[key]] = values[key].trim(); });
      const result = await setupAdminApi.putSettings(body);
      if (!result.ok) {
        setError(result.message || 'Datele nu au putut fi salvate. Încearcă din nou.');
        return;
      }
      refreshChurchIdentity();
      await reloadSettings();
      await advance('done');
    });
  }

  const preview = previewValues({
    // What is typed overlays what was saved
    name: values.name, shortName: values.shortName,
    primaryColor: settingText(settings, 'church_primary_color'), accentColor: settingText(settings, 'church_accent_color'),
    logoUrl: churchLogoSrc({ logoVersion: settingText(settings, 'church_logo_version') }),
  });

  return (
    <SetupShell step="church" steps={steps} onContinue={() => undefined} formId={FORM_ID} busy={busy} continueDisabled={!settings} preview={preview}>
      <form id={FORM_ID} onSubmit={onSubmit} className="space-y-5" noValidate>
        <StepAlert message={error} />
        {!settings && <p role="status" className="text-base text-stone-600">Se citesc datele salvate…</p>}
        <p className="text-lg text-stone-700">Aceste date apar în antetul documentelor și pe paginile pe care le văd membrii.</p>
        <TextField id="church-name" label="Numele bisericii" value={values.name} onChange={set('name')} inputRef={nameField} required maxLength={255} autoComplete="organization" invalid={Boolean(error) && !values.name.trim()} />
        <TextField id="church-short-name" label="Numele scurt (nu e obligatoriu)" value={values.shortName} onChange={set('shortName')} maxLength={100} hint="Apare în meniu și pe telefon. Dacă îl lași gol, se folosește numele întreg." />
        <TextField id="church-address" label="Adresa (nu e obligatoriu)" value={values.address} onChange={set('address')} maxLength={500} autoComplete="street-address" />
        <TextField id="church-locality" label="Localitatea (nu e obligatoriu)" value={values.locality} onChange={set('locality')} maxLength={255} hint="Apare în antetul documentelor." />
        <TextField id="church-email" label="Emailul bisericii (nu e obligatoriu)" type="email" value={values.email} onChange={set('email')} maxLength={255} autoComplete="email" />
        <TextField id="church-phone" label="Telefonul bisericii (nu e obligatoriu)" type="tel" value={values.phone} onChange={set('phone')} maxLength={50} autoComplete="tel" />
      </form>
    </SetupShell>
  );
}
