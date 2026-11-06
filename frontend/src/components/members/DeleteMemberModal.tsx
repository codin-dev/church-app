'use client';

import { useState } from 'react';
import { CircleX, Lightbulb, TriangleAlert } from 'lucide-react';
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
    <div className="fixed inset-0 bg-slate-950/50 flex items-center justify-center z-50 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="delete-member-title" className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <h2 id="delete-member-title" className="text-2xl font-bold text-red-600 mb-4">
            <TriangleAlert className="inline h-5 w-5 -mt-1 mr-1.5" aria-hidden="true" />Ștergere permanentă membru
          </h2>

          <div className="bg-red-50 border-l-4 border-red-500 p-4 mb-6">
            <div className="flex">
              <CircleX className="h-5 w-5 shrink-0 text-red-400" aria-hidden="true" />
              <div className="ml-3">
                <h3 className="text-sm font-medium text-red-800">ATENȚIE: Acțiune ireversibilă</h3>
                <p className="mt-2 text-sm text-red-700">Această acțiune va ȘTERGE PERMANENT membrul din baza de date.</p>
              </div>
            </div>
          </div>

          <div className="mb-6">
            <h3 className="font-semibold text-slate-900 mb-2">Membru de șters:</h3>
            <div className="bg-slate-50 p-4 rounded-xl space-y-2">
              <p><span className="font-medium">Nume:</span> {member.full_name}</p>
              <p><span className="font-medium">Telefon:</span> {formatPhone(member.phone_number) || 'N/A'}</p>
              <p className="break-all"><span className="font-medium">Email:</span> {member.email || 'N/A'}</p>
            </div>
          </div>

          <div className="mb-6 bg-yellow-50 border border-yellow-200 rounded-xl p-4">
            <h3 className="font-semibold text-yellow-900 mb-2">Consecințe ștergere:</h3>
            <ul className="list-disc list-inside space-y-1 text-sm text-yellow-800">
              <li>Membrul va fi eliminat PERMANENT din baza de date</li>
              <li>Adeverințele emise pentru acest membru vor rămâne în sistem (ca istoric)</li>
              <li>Legăturile cu familia vor fi eliminate</li>
              <li>Contul utilizator asociat (dacă există) va fi dezactivat</li>
            </ul>
          </div>

          <div className="mb-6 bg-brand-50 border border-brand-200 rounded-xl p-4">
            <h3 className="font-semibold text-brand-ink mb-2"><Lightbulb className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Alternativă recomandată:</h3>
            <p className="text-sm text-brand-ink">
              Dacă membrul s-a mutat la altă biserică sau nu mai este activ, folosiți funcția{' '}
              <span className="font-semibold">„Actualizează status membru”</span> din pagina membrului în loc de ștergere.
              Aceasta va păstra istoricul și va actualiza statusul membrului.
            </p>
          </div>

          <div className="mb-6">
            <label htmlFor="members-deleteConfirmation" className="block text-sm font-semibold text-slate-800 mb-2">
              Pentru a confirma ștergerea, tastați <span className="font-mono font-bold text-red-600">DELETE</span>:
            </label>
            <input
              id="members-deleteConfirmation"
              type="text"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              placeholder="Tastați DELETE pentru confirmare"
              className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-red-500 font-mono focus:outline-none"
              disabled={deleting}
            />
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 px-4 py-2 bg-surface border border-line-strong text-slate-800 rounded-xl hover:bg-slate-50 disabled:opacity-50 min-h-12"
              disabled={deleting}
            >
              Anulare
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={confirmation !== 'DELETE' || deleting}
              className="flex-1 px-4 py-2 bg-surface border border-red-200 text-red-700 rounded-xl hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed min-h-12"
            >
              {deleting ? 'Se șterge...' : 'Șterge permanent'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
