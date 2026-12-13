'use client';

import ContactMenu from '@/components/ui/ContactMenu';

/** A member's e-mail or phone on the record: a label, then the value one taps for call / write / copy */
export default function ContactField({ kind, value }: { kind: 'email' | 'phone'; value: string | null | undefined }) {
  if (!value?.trim()) return null;
  return (
    <div className="min-w-0">
      <p className="text-sm text-slate-600">{kind === 'email' ? 'Email' : 'Telefon'}</p>
      <ContactMenu kind={kind} value={value} icon
        className="-mx-2 min-h-11 px-2 font-medium text-brand-ink underline decoration-dotted underline-offset-4 hover:bg-brand-50" />
    </div>
  );
}
