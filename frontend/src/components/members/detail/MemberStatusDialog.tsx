'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { memberApi } from '@/lib/memberApi';

type MemberStatusChoice = 'active' | 'transfer' | 'manual' | 'deceased' | 'excluded';

interface MemberStatusDialogProps {
  memberId: number;
  onClose: () => void;
}

/** Marks a member as transferred, excluded, deceased or inactive (or active again) */
export default function MemberStatusDialog({ memberId, onClose }: MemberStatusDialogProps) {
  const router = useRouter();
  const [moveData, setMoveData] = useState({
    status: 'manual' as MemberStatusChoice,
    reason: '',
    transferToChurch: '',
    notes: '',
  });

  const handleUpdate = async () => {
    if (!moveData.reason || moveData.reason.trim().length === 0) {
      alert('Vă rugăm să specificați un motiv.');
      return;
    }

    if (moveData.status === 'transfer' && (!moveData.transferToChurch || moveData.transferToChurch.trim().length === 0)) {
      alert('Vă rugăm să specificați biserica de transfer.');
      return;
    }

    const confirmationMessage = moveData.status === 'active'
      ? 'Sigur doriți să reactivați acest membru? Contul său va fi reactivat.'
      : 'Sigur doriți să actualizați statusul acestui membru? Contul său va fi blocat dacă statusul nu este activ.';
    if (!confirm(confirmationMessage)) return;

    try {
      const response = await memberApi.updateMemberStatus(memberId, moveData);
      if (response.success) {
        alert('Statusul membrului a fost actualizat cu succes.');
        router.push('/dashboard/members');
      }
    } catch (error) {
      alert('Eroare la actualizarea statusului membrului.');
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-6 w-full max-w-md">
        <h3 className="text-xl font-semibold mb-4">Actualizează Status Membru</h3>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Status *
            </label>
            <select
              value={moveData.status}
              onChange={(e) => setMoveData({ ...moveData, status: e.target.value as MemberStatusChoice })}
              className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:border-focus focus:ring-focus/20"
            >
              <option value="active">Activ</option>
              <option value="transfer">Transfer</option>
              <option value="excluded">Exclus (disciplinar)</option>
              <option value="deceased">Decedat</option>
              <option value="manual">Manual/Altul</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Motiv *
            </label>
            <input
              type="text"
              value={moveData.reason}
              onChange={(e) => setMoveData({ ...moveData, reason: e.target.value })}
              className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:border-focus focus:ring-focus/20"
              placeholder="Specificați motivul..."
            />
          </div>

          {moveData.status === 'transfer' && (
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                Biserică Transfer *
              </label>
              <input
                type="text"
                value={moveData.transferToChurch}
                onChange={(e) => setMoveData({ ...moveData, transferToChurch: e.target.value })}
                className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:border-focus focus:ring-focus/20"
                placeholder="Numele bisericii"
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Note (opțional)
            </label>
            <textarea
              value={moveData.notes}
              onChange={(e) => setMoveData({ ...moveData, notes: e.target.value })}
              className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:border-focus focus:ring-focus/20"
              rows={3}
              placeholder="Note suplimentare..."
            />
          </div>
        </div>

        <div className="flex gap-2 mt-6">
          <button
            onClick={handleUpdate}
            className="flex-1 bg-surface border border-red-200 text-red-700 px-4 py-2 rounded-xl hover:bg-red-50 min-h-12"
          >
            Actualizează
          </button>
          <button
            onClick={onClose}
            className="flex-1 bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
          >
            Anulează
          </button>
        </div>
      </div>
    </div>
  );
}
