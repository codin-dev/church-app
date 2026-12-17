'use client';

import { TriangleAlert } from 'lucide-react';
import { Dialog } from '@/components/feedback/Dialog';
import { FamilyStats } from '@/lib/familyApi';

interface DeleteFamilyModalProps {
  family: FamilyStats;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Confirmation dialog for deleting a family; its members stay in the app, only unlinked. */
export default function DeleteFamilyModal({ family, deleting, onCancel, onConfirm }: DeleteFamilyModalProps) {
  return (
    <Dialog onDismiss={onCancel} labelledBy="delete-family-title" busy={deleting}>
      <div data-danger="true" className="bg-white rounded-2xl max-w-md w-full">
        <div className="p-6">
          <span className="decision-icon mb-4"><TriangleAlert aria-hidden size={22} /></span>
          <h2 id="delete-family-title">Ștergi familia „{family.family_name}”?</h2>
          <p className="my-3 text-ink-soft">Cap de familie: {family.head_name}</p>
          <p className="mb-6">Familia se șterge definitiv. Fișele membrilor se păstrează, fără legătura cu această familie.</p>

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
              disabled={deleting}
              className="flex-1 px-4 py-2 bg-red-700 text-white rounded-xl hover:bg-red-800 disabled:opacity-50 disabled:cursor-not-allowed min-h-12"
            >
              {deleting ? 'Se șterge...' : 'Șterge familia'}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
