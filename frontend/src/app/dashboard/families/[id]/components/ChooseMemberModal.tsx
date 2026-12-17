'use client';

import { Dialog } from '@/components/feedback/Dialog';

interface Props {
  title: string;
  /** A warning shown above the choice */
  notice?: string;
  label: string;
  selectId: string;
  options: { id: number; label: string }[];
  value: number;
  loading: boolean;
  confirmLabel: string;
  onChange: (id: number) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Picks one person from a list (a spouse or child to add, a new head of family) */
export default function ChooseMemberModal({
  title, notice, label, selectId, options, value, loading, confirmLabel, onChange, onConfirm, onCancel,
}: Props) {
  return (
    <Dialog onDismiss={onCancel}>
      <div className="bg-white rounded-lg max-w-md w-full">
        <div className="p-6">
          <h2 className="text-2xl font-bold text-slate-900 mb-4">{title}</h2>

          {loading ? (
            <div className="text-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand mx-auto"></div>
            </div>
          ) : (
            <div className="space-y-4">
              {notice && (
                <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4">
                  <p className="text-sm text-yellow-800">{notice}</p>
                </div>
              )}

              <div>
                <label htmlFor={selectId} className="block text-sm font-semibold text-slate-800 mb-2">{label}</label>
                <select id={selectId}
                  value={value}
                  onChange={(e) => onChange(Number(e.target.value))}
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:border-focus focus:ring-focus/20"
                >
                  <option value={0}>-- Selectează --</option>
                  {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
              </div>

              <div data-actions className="flex gap-2 mt-6">
                <button
                  data-dismiss
                  className="flex-1 bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
                >
                  Anulează
                </button>
                <button
                  onClick={onConfirm}
                  disabled={value === 0}
                  className="flex-1 bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep disabled:bg-brand-300 disabled:cursor-not-allowed min-h-12"
                >
                  {confirmLabel}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
