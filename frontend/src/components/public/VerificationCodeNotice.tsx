'use client';

export type CodeDelivery = 'sent' | 'resent' | 'unchanged';

const titles: Record<CodeDelivery, string> = {
  sent: 'Am trimis un cod',
  resent: 'Am retrimis același cod',
  unchanged: 'Codul a fost deja trimis',
};

const details: Record<CodeDelivery, string> = {
  sent: 'Verifică mesajele primite și introdu codul din 6 cifre. Poate dura câteva momente.',
  resent: 'Codul este același ca în mesajul anterior, deci poți folosi oricare dintre mesaje.',
  unchanged: 'Pentru siguranță nu îl mai trimitem acum. Codul din mesajele deja primite este în continuare valabil.',
};

/** What happened to the code, and where to look for a message that a spam filter caught. */
export default function VerificationCodeNotice({ delivery, channel }: { delivery: CodeDelivery; channel: 'email' | 'phone' }) {
  return (
    <>
      <p className="font-semibold text-brand-deep">{titles[delivery]}</p>
      <p className="mt-1 text-sm leading-5 text-brand-ink">{details[delivery]}</p>
      <SpamHint channel={channel} className="mt-3" />
    </>
  );
}

/**
 * Codes often land in spam (email filters, and the spam folder of SMS apps), and people then
 * think the site is broken; this says where to look, before and after a code is sent.
 */
export function SpamHint({ channel, className = '' }: { channel: 'email' | 'phone'; className?: string }) {
  return (
    <div role="note" className={`rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-5 text-amber-950 ${className}`}>
      <p className="font-semibold">Nu găsești codul? Verifică și dosarul Spam.</p>
      <p className="mt-1">
        {channel === 'email'
          ? 'Emailul cu codul poate ajunge în Spam, Mesaje nedorite sau Promoții. Dacă îl găsești acolo, marchează-l ca „Nu este spam”, ca următoarele mesaje să ajungă în Inbox.'
          : 'Unele telefoane mută SMS-urile cu coduri în dosarul de spam al aplicației de mesaje (de exemplu „Spam și blocate” în Google Messages sau „Necunoscuți” pe iPhone). Dacă îl găsești acolo, marchează-l ca „Nu este spam”.'}
      </p>
    </div>
  );
}

/** The delivery a verification response describes. */
export function codeDelivery(data: { reused: boolean; resent?: boolean }): CodeDelivery {
  if (!data.reused) return 'sent';
  return data.resent ? 'resent' : 'unchanged';
}
