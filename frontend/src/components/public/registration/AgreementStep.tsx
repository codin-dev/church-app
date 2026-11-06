'use client';

import Link from 'next/link';
import type { StepProps } from './PersonalSteps';
import { SectionTitle, TickBox } from './FormControls';
import { refreshChurchIdentity, useChurchIdentityState } from '@/hooks/useChurchIdentity';
import { IDENTITY_FAILED_MESSAGE, commitmentsTickLabel, tickCommitments } from './agreement';

export default function AgreementStep({ form, update }: StepProps) {
  const { identity: church, failed } = useChurchIdentityState();
  const { commitments } = church;
  // The configured name is used as is, matching the PDF; "biserica" (capitalised at the start of a sentence) only when none is set. The address clause is dropped when empty.
  const churchRef = church.name || 'biserica';
  const churchRefWithAddress = church.address ? `${churchRef}, ${church.address}` : churchRef;
  const churchSentenceStart = church.name || 'Biserica';
  if (failed) {
    return (
      <div role="alert" className="space-y-4 rounded-2xl border border-amber-300 bg-amber-50 p-5">
        <p className="text-lg leading-7 text-amber-950">{IDENTITY_FAILED_MESSAGE}</p>
        <button type="button" onClick={refreshChurchIdentity}
          className="min-h-12 rounded-xl bg-brand px-6 py-3 font-semibold text-white">
          Încearcă din nou
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-8">
      {commitments.length > 0 && (
      <div className="space-y-4">
        <SectionTitle>Mă angajez să respect:</SectionTitle>
        <ol className="space-y-2">
          {commitments.map((text, index) => (
            <li key={text} className="flex gap-3 rounded-xl bg-slate-50 px-4 py-3 text-slate-800">
              <span className="font-bold text-brand-ink">{index + 1}.</span>
              <span>{text}</span>
            </li>
          ))}
        </ol>
        <TickBox id="register-commitments" checked={form.commitmentsAccepted} onChange={checked => update(tickCommitments(checked, commitments))}>
          {commitmentsTickLabel(commitments.length)}
        </TickBox>
      </div>
      )}

      <div className={commitments.length > 0 ? 'space-y-4 border-t border-slate-200 pt-7' : 'space-y-4'}>
        <SectionTitle>Declarație de consimțământ</SectionTitle>
        <p className="leading-6 text-slate-700">
          <strong>Pe scurt:</strong> biserica păstrează datele tale și ale copiilor tăi sub 18 ani doar pentru buna organizare
          a activităților ei. Poți retrage acordul oricând, dar asta duce la pierderea calității de membru.
        </p>
        <details className="group rounded-2xl border border-slate-200 bg-white">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 font-semibold text-brand-ink">
            Citește declarația completă
            <span aria-hidden="true" className="transition group-open:rotate-180">▾</span>
          </summary>
          <div className="space-y-3 border-t border-slate-200 px-5 py-4 text-sm leading-6 text-slate-700">
            <p>
              Sunt de acord ca {churchRefWithAddress} să fie autorizată să proceseze /
              stocheze / editeze datele mele personale și cele ale copiilor mei/noștri, care au vârsta sub 18 ani, ele fiind necesare
              unei bune organizări și desfășurări a activităților acesteia, conform cu art. 5 și așa cum este prevăzut la articolul 91
              al regulamentului UE 2016/679 din 27 aprilie 2016.
            </p>
            <p>
              Consimțământul în ceea ce privește prelucrarea / stocarea / editarea datelor cu caracter personal, precum și furnizarea
              datelor menționate mai jos sunt voluntare. Acest consimțământ poate fi revocat în orice moment cu efect ulterior către
              {churchRef}.
            </p>
            <p>
              Vă rog să aveți în vedere că revocarea consimțământului nu afectează legalitatea utilizării datelor înainte de retragerea
              consimțământului (notificarea nu are impact retroactiv). Retragerea consimțământului duce la pierderea calității membrale.
              {churchSentenceStart} păstrează datele personale ale membrilor majori sau membrilor aparținători
              (copiii) atâta timp cât este necesar scopului pentru care au fost colectate, în concordanță cu legislația privind
              protecția datelor personale.
            </p>
            <p>Dacă consimțământul nu este acordat sau a fost revocat, datele personale nu vor fi utilizate în scopurile de mai sus.</p>
            <p>
              Mai multe detalii găsești în{' '}
              <Link href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink underline underline-offset-2">
                Politica de confidențialitate
              </Link>.
            </p>
          </div>
        </details>
        <TickBox id="register-consent" checked={form.consentAccepted} onChange={consentAccepted => update({ consentAccepted })}>
          Am înțeles această declarație de consimțământ și sunt de acord cu procesarea datelor mele personale și ale copiilor mei/noștri.
        </TickBox>
      </div>

      <p className="text-sm leading-6 text-slate-500">
        Bifarea ține loc de semnătură pe cererea online. Data o înregistrăm automat când trimiți cererea.
      </p>
    </div>
  );
}
