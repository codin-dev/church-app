'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Member } from '@/types';
import { formatPhone } from './memberDisplay';

interface DeleteMemberModalProps {
  member: Member;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Permanent delete confirmation — the user has to type DELETE. */
export default function DeleteMemberModal({ member, deleting, onCancel, onConfirm }: DeleteMemberModalProps) {
  const [confirmation, setConfirmation] = useState('');

  return (
    <Dialog onDismiss={onCancel} labelledBy="delete-member-title" expanded busy={deleting}>
      <div data-danger="true" className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <span className="decision-icon mb-4"><TriangleAlert aria-hidden size={22} /></span>
          <h2 id="delete-member-title">Ștergi definitiv fișa de membru?</h2>
          <p className="mb-4 mt-2 text-ink-soft">După ștergere, nu mai poți recupera fișa.</p>
          <div className="mb-5 rounded-xl bg-ground p-4 text-sm">
            <p className="font-semibold">{member.full_name}</p>
            <p>Telefon: {formatPhone(member.phone_number) || '—'}</p>
            <p>E-mail: {member.email || '—'}</p>
          </div>
          <ul className="mb-4 list-disc space-y-1 pl-5 text-ink-body">
            <li>Se șterg legăturile cu familia.</li>
            <li>Dacă membrul are cont, acesta va fi dezactivat.</li>
            <li>Adeverințele emise rămân în istoric.</li>
          </ul>
          <p className="mb-6 text-sm text-ink-soft">
            Dacă membrul s-a mutat sau nu mai este activ, îi poți schimba statusul pentru a păstra istoricul.
          </p>

          <div className="mb-6">
            <label htmlFor="members-deleteConfirmation" className="block text-sm font-semibold text-slate-800 mb-2">
              Pentru confirmare, scrie <span className="font-mono font-bold text-red-600">DELETE</span>
            </label>
            <input
              id="members-deleteConfirmation"
              type="text"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              placeholder="DELETE"
              className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-red-500 font-mono focus:outline-none"
              disabled={deleting}
            />
          </div>

          <div data-actions className="flex flex-col-reverse gap-3 sm:flex-row">
            <button
              type="button"
              data-dismiss
              className="flex-1 px-4 py-2 bg-surface border border-line-strong text-slate-800 rounded-xl hover:bg-slate-50 disabled:opacity-50 min-h-12"
              disabled={deleting}
            >
              Anulează
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={confirmation !== 'DELETE' || deleting}
              className="flex-1 px-4 py-2 bg-red-700 text-white rounded-xl hover:bg-red-800 disabled:opacity-50 disabled:cursor-not-allowed min-h-12"
            >
              {deleting ? 'Se șterge...' : 'Șterge permanent'}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
