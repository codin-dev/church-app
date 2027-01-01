import { AudioLines, Music2, Mic } from 'lucide-react';
import { roles as roleLabels } from '@/lib/singingStats';
import { Dialog } from '@/components/feedback/Dialog';
import { useState, useEffect } from 'react';
import { api } from '@/lib/api';
import { Singer } from '@/lib/api/singing';

interface MemberOption {
  id: number;
  first_name: string;
  last_name: string;
  full_name: string;
  gender: string;
}

interface MemberFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: Omit<Singer, 'member_name'>) => void;
  existingMember?: Singer | null;
  existingMemberIds: number[];
}

export default function MemberFormModal({
  isOpen,
  onClose,
  onSave,
  existingMember,
  existingMemberIds,
}: MemberFormModalProps) {
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [memberId, setMemberId] = useState<number>(0);
  const [roles, setRoles] = useState({ lead: true, backup: false, organ: false });
  const [serviceRestriction, setServiceRestriction] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [loadingMembers, setLoadingMembers] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setRoles({ lead: existingMember?.lead ?? true, backup: !!existingMember?.backup, organ: !!existingMember?.organ });
      setServiceRestriction(existingMember?.service_restriction || null);
      setMemberId(existingMember?.member_id || 0);
      setSearch('');

    }
  }, [isOpen, existingMember]);

  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!isOpen || existingMember) return;
    let active = true;
    setLoadingMembers(true);
    setFailed(false);
    const timer = setTimeout(() => {
      api.get<{ members: MemberOption[] }>('/members?limit=100&search=' + encodeURIComponent(search.trim()))
        .then(response => { if (active) setMembers(response.data?.members ?? []); })
        .catch(() => { if (active) { setMembers([]); setFailed(true); } })
        .finally(() => { if (active) setLoadingMembers(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [search, isOpen, existingMember]);

  if (!isOpen) return null;

  const availableMembers = members.filter(m => !existingMemberIds.includes(m.id));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalMemberId = existingMember ? existingMember.member_id : memberId;
    if (!finalMemberId) return;
    onSave({
      member_id: finalMemberId,
      ...roles,
      service_restriction: serviceRestriction,
    });
  };

  return (
    <Dialog onDismiss={onClose} protectChanges expanded>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md mx-4">
        <form onSubmit={handleSubmit}>
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-lg font-semibold text-slate-900">
              {existingMember ? 'Editează rolurile' : 'Adaugă persoană'}
            </h2>
          </div>

          <div className="px-6 py-4 space-y-4">
            {/* Member selection */}
            {existingMember ? (
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">Membru</label>
                <p className="text-sm text-slate-900 bg-slate-50 px-3 py-2 rounded-md">
                  {existingMember.member_name}
                </p>
              </div>
            ) : (
              <div>
                <label htmlFor="components-search" className="block text-sm font-semibold text-slate-800 mb-1">
                  Membru <span className="text-red-500">*</span>
                </label>
                <input id="components-search"
                  type="text"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setMemberId(0); }}
                  className="w-full border border-slate-300 rounded-xl px-3 py-3 text-sm focus:ring-2 focus:border-focus focus:ring-focus/20 focus:border-brand outline-none mb-2 focus:outline-none"
                  placeholder="Caută membru..."
                />
                <select
                  value={memberId}
                  onChange={(e) => setMemberId(Number(e.target.value))}
                  className="w-full border border-slate-300 rounded-xl px-3 py-3 text-sm focus:ring-2 focus:border-focus focus:ring-focus/20 focus:border-brand outline-none focus:outline-none"
                  aria-label="Rezultatele căutării" required
                  size={5}
                >
                  <option value={0} disabled>
                    -- Selectează --
                  </option>
                  {loadingMembers ? (
                    <option disabled>Se încarcă...</option>
                  ) : (
                    failed ? <option disabled>Nu am putut încărca membrii.</option> :
                    !availableMembers.length ? <option disabled>Nu am găsit membri disponibili.</option> :
                    availableMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name || `${m.last_name} ${m.first_name}`} ({m.gender})
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            <fieldset>
              <legend className="mb-2 text-sm font-semibold">Roluri</legend>
              <div className="grid grid-cols-2 gap-2">
                {([['lead', Mic], ['backup', AudioLines], ['organ', Music2]] as const).map(([role, Icon]) => (
                  <label key={role} className={role === 'organ' ? 'col-span-2 cursor-pointer' : 'cursor-pointer'}>
                    <input type="checkbox" className="peer sr-only" checked={roles[role]}
                      onChange={event => setRoles({ ...roles, [role]: event.target.checked })}/>
                    <span className="flex min-h-11 items-center gap-2 rounded-xl border border-line-strong px-2 py-2 text-xs font-medium peer-checked:border-brand-ink peer-checked:bg-brand-50 peer-checked:ring-1 peer-checked:ring-brand-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand">
                      <Icon size={16} className="shrink-0" aria-hidden="true"/>{roleLabels[role]}
                    </span>
                  </label>
                ))}
              </div>
              {roles.organ && (roles.lead || roles.backup) && <p className="mt-2 text-xs text-slate-600">
                {roleLabels[roles.lead ? 'organLead' : 'organBackup']} la același serviciu.
              </p>}
            </fieldset>
            <fieldset>
              <legend className="text-sm font-semibold mb-1">Disponibilitate</legend>
              {[null, 'Dimineata', 'Seara'].map((value, i) =>
                <label key={i} className="flex items-center gap-2 py-2 text-sm">
                  <input type="radio" name="availability" checked={serviceRestriction === value}
                    onChange={() => setServiceRestriction(value)}/>
                  {['Dimineața și seara', 'Doar dimineața', 'Doar seara'][i]}
                </label>)}
              {serviceRestriction === 'none' && <p className="text-sm text-amber-900">Confirmă când poate participa.</p>}
            </fieldset>
          </div>

          <div data-actions className="px-6 py-4 border-t border-slate-200 flex justify-end gap-3">
            <button
              type="button"
              data-dismiss
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 min-h-12"
            >
              Anulează
            </button>
            <button
              type="submit" disabled={!memberId || !Object.values(roles).some(Boolean) || serviceRestriction === 'none'}
              className="px-4 py-2 text-sm font-medium text-white bg-brand rounded-xl hover:bg-brand-deep min-h-12 disabled:opacity-50"
            >
              Salvează
            </button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
