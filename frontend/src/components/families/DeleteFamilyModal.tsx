'use client';

import { FamilyStats } from '@/lib/familyApi';

interface DeleteFamilyModalProps {
  family: FamilyStats;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Confirmation dialog for deleting a family; its members stay in the app, only unlinked. */
export default function DeleteFamilyModal({ family, deleting, onCancel, onConfirm }: DeleteFamilyModalProps) {
  const count = family.member_count;
  const membersText = count === 1 ? 'persoana din ea rămâne' : `cele ${count} persoane din ea rămân`;
  return (
    <div className="fixed inset-0 bg-slate-950/50 flex items-center justify-center z-50 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="delete-family-title" className="bg-white rounded-2xl max-w-md w-full">
        <div className="p-6">
          <h2 id="delete-family-title" className="text-2xl font-bold text-red-600 mb-4">Ștergere familie</h2>

          <div className="bg-yellow-50 border-l-4 border-yellow-500 p-4 mb-6">
            <p className="text-sm text-yellow-800">Această acțiune va șterge permanent familia din baza de date.</p>
            {count > 0 && (
              <p className="text-sm text-yellow-800 mt-2">
                Persoanele nu sunt șterse: {membersText} în aplicație, doar fără familie.
              </p>
            )}
          </div>

          <div className="mb-6">
            <h3 className="font-semibold text-slate-900 mb-2">Familie de șters:</h3>
            <div className="bg-slate-50 p-4 rounded-xl">
              <p><span className="font-medium">Nume:</span> {family.family_name}</p>
              <p><span className="font-medium">Cap de familie:</span> {family.head_name}</p>
            </div>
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
              disabled={deleting}
              className="flex-1 px-4 py-2 bg-surface border border-red-200 text-red-700 rounded-xl hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed min-h-12"
            >
              {deleting ? 'Se șterge...' : 'Șterge'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
