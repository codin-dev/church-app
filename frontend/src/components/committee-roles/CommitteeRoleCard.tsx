'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { listFieldClass } from '@/components/ui/ListToolbar';
import { CommitteeRoleInput, CommitteeRoleItem } from '@/lib/api/committeeRoles';

interface CommitteeRoleCardProps {
  /** The saved role, or null for a new one */
  role: CommitteeRoleItem | null;
  /** Message of the last failed save of this card */
  error?: string;
  onSave: (input: CommitteeRoleInput) => Promise<void>;
  onDelete?: () => void;
  onCancel?: () => void;
}

/** One committee role: name and order, saved with its own button. */
export default function CommitteeRoleCard({ role, error, onSave, onDelete, onCancel }: CommitteeRoleCardProps) {
  const [label, setLabel] = useState(role?.label ?? '');
  const [sortOrder, setSortOrder] = useState(role?.sortOrder ?? 0);
  const [saving, setSaving] = useState(false);
  const id = role ? `committee-role-${role.key}` : 'committee-role-new';
  const dirty = !role || label !== role.label || sortOrder !== role.sortOrder;

  const save = async () => {
    setSaving(true);
    try {
      await onSave({ label, sortOrder });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-label={role?.label || 'Rol nou'} className="rounded-2xl border border-line bg-white p-4 shadow-sm sm:p-6">
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <div>
          <label htmlFor={`${id}-label`} className="mb-2 block text-sm font-semibold text-slate-800">Nume</label>
          <input id={`${id}-label`} value={label} maxLength={255} onChange={(e) => setLabel(e.target.value)} className={listFieldClass} />
        </div>
        <div>
          <label htmlFor={`${id}-order`} className="mb-2 block text-sm font-semibold text-slate-800">Ordine</label>
          <input
            id={`${id}-order`} type="number" min={0} value={sortOrder}
            onChange={(e) => setSortOrder(Math.max(0, parseInt(e.target.value) || 0))} className={listFieldClass}
          />
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p>}

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button" onClick={save} disabled={saving || !dirty || !label.trim()}
          className="min-h-12 rounded-xl bg-brand px-6 py-2 font-semibold text-white hover:bg-brand-deep disabled:opacity-50"
        >
          {saving ? 'Se salvează...' : role ? 'Salvează' : 'Adaugă rolul'}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="min-h-12 rounded-xl border border-line-strong bg-surface px-6 py-2 text-slate-800 hover:bg-slate-50">
            Anulează
          </button>
        )}
        {role && onDelete && (
          <>
            <span className="text-sm text-slate-600 sm:ml-auto">
              {role.memberCount === 0 ? 'Niciun membru' : `${role.memberCount} ${role.memberCount === 1 ? 'membru' : 'membri'} în comitete`}
            </span>
            <button
              type="button" onClick={onDelete} aria-label={`Șterge rolul ${role.label}`}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 py-2 font-semibold text-red-700 hover:bg-red-50"
            >
              <Trash2 className="h-5 w-5" aria-hidden="true" />
              Șterge
            </button>
          </>
        )}
      </div>
    </section>
  );
}
