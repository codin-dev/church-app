'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Mail, MessageSquare, Phone } from 'lucide-react';
import ActionsMenu, { type ActionsMenuItem } from '@/components/ui/ActionsMenu';
import { copyText } from '@/lib/clipboard';
import { emailBreakParts, mailtoHref, smsHref, telHref } from '@/lib/contactLinks';
import { formatPhone } from '@/components/members/memberDisplay';

interface ContactMenuProps {
  kind: 'email' | 'phone';
  value: string | null | undefined;
  /** Text classes for the tappable value (size, colour) */
  className?: string;
  /** Show a phone or envelope icon before the value */
  icon?: boolean;
  /** Cut a long value with "…" on one line instead of wrapping it (tables) */
  truncate?: boolean;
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
 * An e-mail or phone number one taps to get a small menu: write an e-mail, or call / send an SMS,
 * and copy it. A short "Copiat" note confirms the copy. Taps never reach a clickable row behind it.
 */
export default function ContactMenu({ kind, value, className = 'text-brand-ink', icon = false, truncate = false }: ContactMenuProps) {
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const text = value?.trim();
  if (!text) return null;

  const isEmail = kind === 'email';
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
  const shown = isEmail ? (truncate ? text : <BreakableEmail email={text} />) : formatPhone(text);

  return (
    <>
      <ActionsMenu
        label={`${isEmail ? 'Email' : 'Telefon'}: ${text}. Opțiuni`}
        align="left"
        items={items}
        className="max-w-full"
        triggerClassName={`inline-flex max-w-full items-center gap-1.5 rounded-md text-left hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-focus/40 ${className}`}
        trigger={
          <>
            {icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
            <span className={`min-w-0 ${truncate ? 'truncate' : 'break-words'}`} title={truncate ? text : undefined}>{shown}</span>
          </>
        }
      />
      <span role="status" className="sr-only">{copied === 'ok' ? 'Copiat' : copied === 'failed' ? 'Nu s-a putut copia' : ''}</span>
      {copied && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-xs items-center justify-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 text-base text-white shadow-navy sm:bottom-8">
          {copied === 'ok' ? <><Check className="h-5 w-5" /> Copiat</> : 'Nu s-a putut copia'}
        </div>
      )}
    </>
  );
}
