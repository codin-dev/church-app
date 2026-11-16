'use client';

import { useState } from 'react';
import { Send } from 'lucide-react';
import UpdateRequestDialog from './UpdateRequestDialog';

interface Props {
  memberId: number;
  memberName: string;
  phone: string | null | undefined;
  email: string | null | undefined;
  onSent: () => void;
}

/** «Cere actualizarea datelor» in the member record's header; the caller shows it only with edit_members. */
export default function UpdateRequestButton({ memberId, memberName, phone, email, onSent }: Props) {
  const [open, setOpen] = useState(false);
  const noContact = !phone?.trim() && !email?.trim();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={noContact}
        title={noContact ? 'Fișa nu are nici telefon, nici email' : undefined}
        className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12 disabled:opacity-60"
      >
        <Send className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />
        Cere actualizarea datelor
      </button>
      {open && <UpdateRequestDialog memberId={memberId} memberName={memberName} onClose={() => setOpen(false)} onSent={onSent} />}
    </>
  );
}
