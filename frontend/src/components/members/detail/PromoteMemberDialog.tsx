'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { notify } from '@/components/feedback/feedback';
import { useState } from 'react';
import { memberApi } from '@/lib/memberApi';

interface PromoteMemberDialogProps {
  memberId: number;
  onClose: () => void;
  onPromoted: () => void;
}

/** Turns a dependent into a registered member (member since defaults to today) */
export default function PromoteMemberDialog({ memberId, onClose, onPromoted }: PromoteMemberDialogProps) {
  const [promoteData, setPromoteData] = useState({
    memberSince: new Date().toISOString().split('T')[0], // Today's date
    memberMethod: '' as '' | 'B' | 'T',
    baptismDate: '',
  });

  const handlePromote = async () => {
    try {
      const data: { memberSince?: string; memberMethod?: 'B' | 'T'; baptismDate?: string } = {};
      if (promoteData.memberSince) data.memberSince = promoteData.memberSince;
      if (promoteData.memberMethod) data.memberMethod = promoteData.memberMethod;
      if (promoteData.baptismDate) data.baptismDate = promoteData.baptismDate;

      const response = await memberApi.promoteMember(memberId, data);
      if (response.success) {
        notify.success('Membrul a fost promovat cu succes la Membru Înregistrat!');
        onPromoted();
      }
    } catch (error) {
      notify.error(error instanceof Error && error.message ? error.message : 'Eroare la promovarea membrului.');
    }
  };

  return (
    <Dialog onDismiss={onClose} protectChanges>
      <div className="bg-white rounded-lg p-6 w-full max-w-md">
        <h3 className="text-xl font-semibold mb-4">Promovează la Membru Înregistrat</h3>

        <p className="text-sm text-slate-600 mb-4">
          Acest membru va fi marcat ca membru înregistrat al bisericii.
        </p>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Membru Din *
            </label>
            <input
              type="date"
              value={promoteData.memberSince}
              onChange={(e) => setPromoteData({ ...promoteData, memberSince: e.target.value })}
              className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <p className="text-xs text-slate-500 mt-1">Data de la care este membru înregistrat (implicit: azi)</p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Metodă Intrare (opțional)
            </label>
            <select
              value={promoteData.memberMethod}
              onChange={(e) => setPromoteData({ ...promoteData, memberMethod: e.target.value as '' | 'B' | 'T' })}
              className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">-- Selectează --</option>
              <option value="B">Botez</option>
              <option value="T">Transfer</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Data Botezului (opțional)
            </label>
            <input
              type="text"
              value={promoteData.baptismDate}
              onChange={(e) => setPromoteData({ ...promoteData, baptismDate: e.target.value })}
              className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="ex: 2023-12-25"
            />
            <p className="text-xs text-slate-500 mt-1">Lăsați gol dacă nu este cunoscut sau deja completat</p>
          </div>
        </div>

        <div data-actions className="flex gap-2 mt-6">
          <button
            data-dismiss
            className="flex-1 bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
          >
            Anulează
          </button>
          <button
            onClick={handlePromote}
            className="flex-1 bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep min-h-12"
          >
            Promovează
          </button>
        </div>
      </div>
    </Dialog>
  );
}
