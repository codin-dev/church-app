'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Mail, MessageSquare, Phone } from 'lucide-react';
import ActionsMenu, { type ActionsMenuItem } from '@/components/ui/ActionsMenu';
import { copyText } from '@/lib/clipboard';
import { emailBreakParts, mailtoHref, smsHref, telHref } from '@/lib/contactLinks';
import { formatPhone } from '../memberDisplay';

interface ContactFieldProps {
  kind: 'email' | 'phone';
  value: string | null | undefined;
}

/** An e-mail address with a possible line break after "@" and before each "." */
function BreakableEmail({ email }: { email: string }) {
  return (
    <>
      {emailBreakParts(email).map((part, i) => (
        <span key={i}>{i > 0 && <wbr />}{part}</span>
      ))}
    </>
  );
}

/**
 * A member's e-mail or phone, as a value one taps: a small menu offers to call, text or write,
 * and to copy it, with a short "Copiat" confirmation next to the label.
 */
export default function ContactField({ kind, value }: ContactFieldProps) {
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const text = value?.trim();
  if (!text) return null;

  const isEmail = kind === 'email';
  const label = isEmail ? 'Email' : 'Telefon';
  const copy = async () => setCopied((await copyText(text)) ? 'ok' : 'failed');
  const items: ActionsMenuItem[] = isEmail
    ? [
        { label: 'Trimite email', icon: Mail, href: mailtoHref(text) },
        { label: 'Copiază adresa', icon: Copy, onClick: copy },
      ]
    : [
        { label: 'Sună', icon: Phone, href: telHref(text) },
        { label: 'Trimite SMS', icon: MessageSquare, href: smsHref(text) },
        { label: 'Copiază numărul', icon: Copy, onClick: copy },
      ];
  const Icon = isEmail ? Mail : Phone;

  return (
    <div className="min-w-0">
      <p className="flex items-center gap-2 text-sm text-slate-600">
        {label}
        <span role="status" className="inline-flex items-center gap-1 font-semibold text-brand-ink">
          {copied === 'ok' && <><Check className="h-4 w-4" aria-hidden="true" /> Copiat</>}
          {copied === 'failed' && <span className="text-red-700">Nu s-a putut copia</span>}
        </span>
      </p>
      <ActionsMenu
        label={`${label}: ${text}. Opțiuni`}
        align="left"
        items={items}
        triggerClassName="-mx-2 inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg px-2 text-left font-medium text-brand-ink hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus/40"
        trigger={
          <>
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words underline decoration-dotted underline-offset-4">
              {isEmail ? <BreakableEmail email={text} /> : formatPhone(text)}
            </span>
          </>
        }
      />
    </div>
  );
}
