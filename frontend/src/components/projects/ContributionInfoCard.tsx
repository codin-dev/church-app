'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { findIban } from '@/lib/projectFormat';


type ContributionInfoCardProps = {
  info: string;
};

/** Screen F „Cum poți contribui”: the admin's free text and, when it holds an IBAN, a copy button. */
export default function ContributionInfoCard({ info }: ContributionInfoCardProps) {
  const iban = findIban(info);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  const copy = async () => {
    if (!iban) return;
    try {
      await navigator.clipboard.writeText(iban);
      setCopied(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };

  return (
    <section id="cum-poti-contribui" className="flex flex-col gap-4 rounded-3xl border border-line bg-white p-5 sm:p-6">
      <h2 className="text-[22px] font-bold leading-[30px] tracking-tight text-ink">Cum poți contribui</h2>
      <p className="whitespace-pre-line break-words text-base leading-6 text-ink-body">{info}</p>
      {iban && (
        <>
          <button
            type="button"
            onClick={copy}
            aria-live="polite"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line-strong bg-white px-4 text-base font-semibold text-slate-800 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {copied ? <Check className="h-5 w-5 text-emerald-600" aria-hidden="true" /> : <Copy className="h-5 w-5" aria-hidden="true" />}
            {copied ? 'IBAN copiat' : 'Copiază IBAN-ul'}
          </button>
          {failed && <p className="text-sm text-ink-soft">Nu am putut copia automat. Selectează IBAN-ul din text: {iban}</p>}
        </>
      )}
    </section>
  );
}
