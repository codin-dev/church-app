'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { listFieldClass } from '@/components/ui/ListToolbar';
import { ServantType, ServantTypeInput } from '@/lib/api/servantTypes';
import { useLeaderWords } from '@/hooks/useLeaderWords';
import { withMain, type LeaderWords } from '@/lib/leaderWords';

/** The checkboxes, with a sentence the admin can understand without knowing the code. */
const capabilities = (leader: LeaderWords, roleName: string | null): Array<{ key: 'leadsChurch' | 'signsDocuments' | 'requiresMale'; label: string; help: string }> => [
  { key: 'leadsChurch', label: 'Conduce biserica', help: `Rolul ${roleName ?? 'de conducător'} include citirea tuturor scrisorilor confidențiale. Activarea online a unui cont nu dă niciodată acest rol; îl dă un administrator din Utilizatori. Un cont creat din fișa membrului îl primește la prima schimbare a parolei, dacă cel care l-a creat poate gestiona conducătorii. O invitație îl dă doar dacă bifezi asta. Bifa de aici nu schimbă conturile deja existente, iar doar un utilizator cu rolul ${roleName ?? 'de conducător'} o poate schimba.` },
  { key: 'signsDocuments', label: 'Semnează documente', help: `Poate fi ales ca ${withMain(leader.lower)}, al cărui nume apare pe documentele tipărite.` },
  { key: 'requiresMale', label: 'Doar pentru frați', help: 'Lasă nebifat dacă și surorile pot avea acest rol, de exemplu învățător la școala duminicală sau dirijor de cor.' },
];

export const NEW_SERVANT_TYPE: ServantTypeInput = {
  name: '', sortOrder: 0, leadsChurch: false, signsDocuments: false, requiresMale: false,
};

const inputOf = (t: ServantType): ServantTypeInput => ({
  name: t.name, sortOrder: t.sortOrder, leadsChurch: t.leadsChurch, signsDocuments: t.signsDocuments, requiresMale: t.requiresMale,
});

interface ServantTypeCardProps {
  /** The saved type, or null for a new one */
  type: ServantType | null;
  /** Whether this user may tick or untick «Conduce biserica» (the Pastor role, or an administrator while nobody holds it) */
  canManageLeaders: boolean;
  /** The Pastor role's own name; null when unknown */
  roleName?: string | null;
  /** Show the «Doar pentru frați» checkbox. The setup wizard hides it: asking about it there felt out of place */
  showRequiresMale?: boolean;
  /** Message of the last failed save of this card */
  error?: string;
  onSave: (input: ServantTypeInput) => Promise<void>;
  onDelete?: () => void;
  onCancel?: () => void;
}

/** One servant type: name, order and its capabilities, saved with its own button. */
export default function ServantTypeCard({ type, canManageLeaders, roleName = null, showRequiresMale = true, error, onSave, onDelete, onCancel }: ServantTypeCardProps) {
  const leader = useLeaderWords();
  const [draft, setDraft] = useState<ServantTypeInput>(type ? inputOf(type) : NEW_SERVANT_TYPE);
  const [saving, setSaving] = useState(false);
  const id = type ? `servant-type-${type.id}` : 'servant-type-new';
  const dirty = !type || JSON.stringify(draft) !== JSON.stringify(inputOf(type));
  const set = (patch: Partial<ServantTypeInput>) => setDraft((d) => ({ ...d, ...patch }));

  const save = async () => {
    setSaving(true);
    try {
      await onSave(draft);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-label={type?.name || 'Tip nou'} className="rounded-2xl border border-line bg-white p-4 shadow-sm sm:p-6">
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <div>
          <label htmlFor={`${id}-name`} className="mb-2 block text-sm font-semibold text-slate-800">Nume</label>
          <input id={`${id}-name`} value={draft.name} maxLength={255} onChange={(e) => set({ name: e.target.value })} className={listFieldClass} />
        </div>
        <div>
          <label htmlFor={`${id}-order`} className="mb-2 block text-sm font-semibold text-slate-800">Ordine</label>
          <input
            id={`${id}-order`} type="number" min={0} value={draft.sortOrder}
            onChange={(e) => set({ sortOrder: Math.max(0, parseInt(e.target.value) || 0) })} className={listFieldClass}
          />
        </div>
      </div>

      <ul className="mt-4 space-y-3">
        {capabilities(leader, roleName).filter(({ key }) => showRequiresMale || key !== 'requiresMale').map(({ key, label, help }) => (
          <li key={key}>
            <label className="flex min-h-12 cursor-pointer items-start gap-3">
              <input
                type="checkbox" checked={draft[key]} disabled={key === 'leadsChurch' && !canManageLeaders} onChange={(e) => set({ [key]: e.target.checked })}
                className="mt-1 h-6 w-6 shrink-0 accent-brand"
              />
              <span>
                <span className="block font-semibold text-ink">{label}</span>
                <span className="block text-sm text-slate-600">{help}</span>
                {key === 'leadsChurch' && !canManageLeaders && (
                  <span className="block text-sm font-semibold text-slate-700">Doar un utilizator cu rolul {roleName ?? 'de conducător'} poate schimba această bifă.</span>
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>

      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p>}

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button" onClick={save} disabled={saving || !dirty || !draft.name.trim()}
          className="min-h-12 rounded-xl bg-brand px-6 py-2 font-semibold text-white hover:bg-brand-deep disabled:opacity-50"
        >
          {saving ? 'Se salvează...' : type ? 'Salvează' : 'Adaugă tipul'}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="min-h-12 rounded-xl border border-line-strong bg-surface px-6 py-2 text-slate-800 hover:bg-slate-50">
            Anulează
          </button>
        )}
        {type && onDelete && (
          <>
            <span className="text-sm text-slate-600 sm:ml-auto">
              {type.memberCount === 0 ? 'Niciun slujitor' : `${type.memberCount} ${type.memberCount === 1 ? 'slujitor' : 'slujitori'}`}
            </span>
            <button
              type="button" onClick={onDelete} aria-label={`Șterge tipul ${type.name}`}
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
