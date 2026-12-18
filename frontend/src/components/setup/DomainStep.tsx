'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { canSkip } from '@/lib/setup';
import { setupAdminApi } from '@/lib/setupAdminApi';
import {
  canApplyDomain, classifyDomainApply, cleanDomain, confirmedSetupTarget, domainMessage, domainTarget, validSetupHost, isIpHost, lostDomainResponse, type DomainCheck,
} from '@/lib/setupSteps';
import { actionButtonClass, linkButtonClass, TextField } from './Field';
import SetupShell from './SetupShell';
import StepAlert from './StepAlert';
import type { StepProps } from './stepTypes';
import { settingText } from './useSavedSettings';
import { useStepRunner } from './useStepRunner';

const FORM_ID = 'domain-step-form';

/** The public address: checked first, then applied (the server gets a certificate, which can take a minute or more). */
export default function DomainStep({ steps, onNavigate, settings, preview }: StepProps) {
  const { busy, error, setError, run, advance } = useStepRunner('domain', onNavigate);
  const [domain, setDomain] = useState('');
  const [check, setCheck] = useState<DomainCheck | null>(null);
  const [applying, setApplying] = useState(false);
  const [unverified, setUnverified] = useState('');
  const [byIp, setByIp] = useState(false);
  const [markedDone, setMarkedDone] = useState(false);

  const saved = settingText(settings, 'public_domain');
  const isDone = steps.domain === 'done' || markedDone;
  useEffect(() => { setByIp(isIpHost(window.location.hostname)); }, []);
  useEffect(() => { if (saved) setDomain(current => current || saved); }, [saved]);
  // The person came back on the saved address (after the switch): the step is done, only Continue is left
  useEffect(() => {
    if (!saved || saved !== window.location.hostname || steps.domain === 'done') return;
    setupAdminApi.setStep('domain', 'done').then(result => { if (result.ok) setMarkedDone(true); }).catch(() => undefined);
  }, [saved, steps.domain]);

  const host = cleanDomain(domain);
  const verdict = check ? domainMessage(check) : null;

  function onCheck(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      setCheck(null);
      setUnverified('');
      if (!host) {
        setError('Scrie adresa, de exemplu biserica.exemplu.ro.');
        return;
      }
      const result = await setupAdminApi.checkDomain(host);
      if (result.ok) setCheck(result.data);
      else setError(result.message || 'Adresa nu a putut fi verificată acum. Încearcă din nou peste câteva minute.');
    });
  }

  function onApply() {
    void run(async () => {
      if (!validSetupHost(host)) {
        setError('Adresa domeniului nu este validă.');
        return;
      }
      setApplying(true);
      let leaving = false;
      try {
        const result = await setupAdminApi.applyDomain(host);
        if (!result.ok) {
          setError(classifyDomainApply(result.status, result.message).message);
          return;
        }
        const target = confirmedSetupTarget(host, result.data);
        if (result.data.proxy === 'applied' && !target) {
          setError('Nu am putut confirma adresa nouă.');
          return;
        }
        // Done on the server before leaving: the other address has no session, the server's state is shared
        try {
          await setupAdminApi.setStep('domain', 'done');
        } catch {
          // The old address may already be gone; the new one resumes from the server's state either way
        }
        if (result.data.proxy === 'applied' && target) {
          window.location.assign(target);
          leaving = true;
          return;
        }
        setUnverified(host);
      } catch {
        setError(lostDomainResponse(host));
      } finally {
        if (!leaving) setApplying(false);
      }
    });
  }

  function skip() {
    void run(async () => { await advance('skipped'); });
  }

  if (unverified) {
    return (
      <SetupShell step="domain" steps={steps} preview={preview} onContinue={() => void onNavigate('next')} onBack={() => void onNavigate('back')}>
        <div className="space-y-4 text-lg text-stone-800">
          <StepAlert tone="warn" message={`Adresa ${unverified} a fost salvată, dar conexiunea sigură (HTTPS) nu a fost verificată: acest server nu are proxy-ul pornit. Atenție: linkurile din emailuri și cheile de acces (passkey) folosesc deja adresa nouă, deși site-ul încă nu se deschide acolo. Cere administratorului serverului să pornească proxy-ul pentru această adresă.`} />
        </div>
      </SetupShell>
    );
  }

  return (
    <SetupShell
      step="domain" steps={steps} preview={preview} onContinue={() => void onNavigate('next')} onBack={() => void onNavigate('back')}
      onSkip={canSkip('domain') && !isDone ? skip : undefined} hideContinue={!isDone} busy={busy}
    >
      <div className="space-y-5 text-lg text-stone-700">
        <p>Dacă ai o adresă proprie, de exemplu <span className="font-semibold">biserica.exemplu.ro</span>, o poți pune acum. Aplicația primește conexiune sigură (HTTPS). Poți sări peste acest pas, dar după ce termini configurarea adresa se schimbă doar de cel care administrează serverul.</p>
        {saved && <p>Adresa salvată: <span className="font-semibold">{saved}</span></p>}
        <form id={FORM_ID} onSubmit={onCheck} className="space-y-4" noValidate>
          <StepAlert message={error} />
          <TextField
            id="setup-domain" label="Adresa bisericii" value={domain} onChange={value => { setDomain(value); setCheck(null); }} maxLength={253} autoComplete="off"
            placeholder="biserica.exemplu.ro" hint="Doar numele, fără https:// și fără alte semne. Adresa trebuie să ducă deja la acest server (înregistrarea DNS)."
          />
          <button type="submit" disabled={busy} className={linkButtonClass}>{busy && !applying ? 'Se verifică…' : 'Verifică adresa'}</button>
        </form>
        {verdict && <StepAlert tone={verdict.tone} message={verdict.text} />}
        {check && canApplyDomain(check) && (
          <div className="space-y-4 rounded-2xl border border-stone-200 p-4">
            <p className="font-semibold text-stone-900">Ce se întâmplă când pui adresa</p>
            <ul className="list-disc space-y-2 pl-6 text-base">
              <li>Serverul cere un certificat pentru {host}. Poate dura un minut sau mai mult. Nu închide pagina.</li>
              <li>La final te ducem la <span className="font-semibold">{domainTarget(host)}</span>. Acolo nu ești încă autentificat: intri din nou cu emailul și parola de administrator și configurarea continuă de unde a rămas.</li>
              {byIp && <li>Ai deschis pagina după o adresă numerică. În timp ce se pune adresa nouă, pagina de acum se poate opri din răspuns. Dacă se întâmplă, deschide {domainTarget(host)} și continuă acolo.</li>}
            </ul>
            <button type="button" onClick={onApply} disabled={busy} className={actionButtonClass}>{applying ? 'Se pune adresa…' : 'Pune această adresă'}</button>
            {applying && <p role="status" className="text-base text-stone-700">Se pornește conexiunea sigură. Poate dura câteva minute; nu închide pagina și nu apăsa din nou.</p>}
          </div>
        )}
      </div>
    </SetupShell>
  );
}
