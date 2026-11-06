'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { refreshChurchIdentity } from '@/hooks/useChurchIdentity';
import { churchLogoSrc } from '@/lib/churchIdentity';
import { canSkip } from '@/lib/setup';
import { setupAdminApi } from '@/lib/setupAdminApi';
import { COLOR_FORMAT_MESSAGE, NEUTRAL_ACCENT, NEUTRAL_PRIMARY, isHexColor, previewValues, primaryColorWarning } from '@/lib/setupSteps';
import ColorField from './ColorField';
import LogoField from './LogoField';
import SetupShell from './SetupShell';
import StepAlert from './StepAlert';
import type { StepProps } from './stepTypes';
import { settingText } from './useSavedSettings';
import { useStepRunner } from './useStepRunner';

const FORM_ID = 'appearance-step-form';

/** Logo and colors. The preview follows every keystroke; the colors are saved with "Continuă". */
export default function AppearanceStep({ steps, onNavigate, settings, reloadSettings }: StepProps) {
  const { busy, error, setError, run, advance } = useStepRunner('appearance', onNavigate);
  const [primary, setPrimary] = useState('');
  const [accent, setAccent] = useState('');
  const touched = useRef(false);

  useEffect(() => {
    if (!settings || touched.current) return;
    setPrimary(settingText(settings, 'church_primary_color'));
    setAccent(settingText(settings, 'church_accent_color'));
  }, [settings]);

  const logoVersion = settingText(settings, 'church_logo_version');

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (!settings) return; // saving before the saved colors are read could wipe them
      if ((primary && !isHexColor(primary)) || (accent && !isHexColor(accent))) {
        setError(COLOR_FORMAT_MESSAGE);
        return;
      }
      const result = await setupAdminApi.putSettings({ church_primary_color: primary, church_accent_color: accent });
      if (!result.ok) {
        setError(result.message || 'Culorile nu au putut fi salvate. Încearcă din nou.');
        return;
      }
      refreshChurchIdentity();
      await reloadSettings();
      await advance('done');
    });
  }

  function skip() {
    void run(async () => { await advance('skipped'); });
  }

  const preview = previewValues({
    name: settingText(settings, 'church_name'), shortName: settingText(settings, 'church_short_name'),
    primaryColor: primary, accentColor: accent, logoUrl: churchLogoSrc({ logoVersion }),
  });

  return (
    <SetupShell step="appearance" steps={steps} onContinue={() => undefined} onBack={() => onNavigate('back')} onSkip={canSkip('appearance') ? skip : undefined} formId={FORM_ID} busy={busy} continueDisabled={!settings} preview={preview}>
      <form id={FORM_ID} onSubmit={onSubmit} className="space-y-6" noValidate>
        <StepAlert message={error} />
        {!settings && <p role="status" className="text-base text-stone-600">Se citesc datele salvate…</p>}
        <p className="text-lg text-stone-700">Alege sigla și culorile bisericii. În dreapta (sau mai jos, pe telefon) vezi cum arată. Le poți schimba oricând din Setări.</p>
        <LogoField logoVersion={logoVersion} onChanged={() => { void reloadSettings(); refreshChurchIdentity(); }} />
        <ColorField
          id="setup-primary-color" label="Culoarea principală" fallback={NEUTRAL_PRIMARY} value={primary} onChange={value => { touched.current = true; setPrimary(value); }}
          hint="Culoarea butoanelor și a meniului. Trebuie să fie destul de închisă ca textul alb să se citească." warning={primaryColorWarning(primary)}
        />
        <ColorField
          id="setup-accent-color" label="Culoarea de accent" fallback={NEUTRAL_ACCENT} value={accent} onChange={value => { touched.current = true; setAccent(value); }}
          hint="Folosită doar pentru mici decorațiuni. Dacă o lași goală, rămâne culoarea neutră."
        />
      </form>
    </SetupShell>
  );
}
