import { Dialog } from '@/components/feedback/Dialog';
import { useState, useEffect } from 'react';
import { api } from '@/lib/api';
import { SingingGroupMember } from '@/lib/api/singingGroups';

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
  onSave: (data: {
    member_id: number;
    voice_type: string;
    is_floating: boolean;
    service_restriction: string | null;
  }) => void;
  existingMember?: SingingGroupMember | null;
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
  const [voiceType, setVoiceType] = useState<string>('lead');
  const [isFloating, setIsFloating] = useState(false);
  const [serviceRestriction, setServiceRestriction] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [loadingMembers, setLoadingMembers] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setVoiceType(existingMember?.voice_type || 'lead');
      setIsFloating(existingMember?.is_floating || false);
      setServiceRestriction(existingMember?.service_restriction || null);
      setMemberId(existingMember?.member_id || 0);
      setSearch('');

      if (!existingMember) {
        loadMembers();
      }
    }
  }, [isOpen, existingMember]);

  const loadMembers = async () => {
    setLoadingMembers(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const response = await api.get<any>('/members?limit=500');
      if (response.success && response.data?.members) {
        setMembers(response.data.members);
      }
    } catch (error) {
      console.error('Failed to load members:', error);
    } finally {
      setLoadingMembers(false);
    }
  };

  if (!isOpen) return null;

  const availableMembers = members.filter(
    (m) =>
      !existingMemberIds.includes(m.id) &&
      (search === '' ||
        (m.full_name || `${m.first_name} ${m.last_name}`).toLowerCase().includes(search.toLowerCase()))
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalMemberId = existingMember ? existingMember.member_id : memberId;
    if (!finalMemberId) return;
    onSave({
      member_id: finalMemberId,
      voice_type: voiceType,
      is_floating: isFloating,
      service_restriction: isFloating ? serviceRestriction : null,
    });
  };

  return (
    <Dialog onDismiss={onClose} protectChanges expanded>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md mx-4">
        <form onSubmit={handleSubmit}>
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-lg font-semibold text-slate-900">
              {existingMember ? 'Editează Membru' : 'Adaugă Membru'}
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
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-3 text-sm focus:ring-2 focus:border-focus focus:ring-focus/20 focus:border-brand outline-none mb-2 focus:outline-none"
                  placeholder="Caută membru..."
                />
                <select
                  value={memberId}
                  onChange={(e) => setMemberId(Number(e.target.value))}
                  className="w-full border border-slate-300 rounded-xl px-3 py-3 text-sm focus:ring-2 focus:border-focus focus:ring-focus/20 focus:border-brand outline-none focus:outline-none"
                  required
                  size={5}
                >
                  <option value={0} disabled>
                    -- Selectează --
                  </option>
                  {loadingMembers ? (
                    <option disabled>Se încarcă...</option>
                  ) : (
                    availableMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name || `${m.last_name} ${m.first_name}`} ({m.gender})
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            {/* Voice type */}
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-2">Tip voce</label>
              <div className="flex gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="voiceType"
                    value="lead"
                    checked={voiceType === 'lead'}
                    onChange={() => setVoiceType('lead')}
                    className="text-brand-ink"
                  />
                  <span className="text-sm">Lead</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="voiceType"
                    value="backup"
                    checked={voiceType === 'backup'}
                    onChange={() => setVoiceType('backup')}
                    className="text-brand-ink"
                  />
                  <span className="text-sm">Fundal</span>
                </label>
              </div>
            </div>

            {/* Floating */}
            <div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFloating}
                  onChange={(e) => {
                    setIsFloating(e.target.checked);
                    if (!e.target.checked) setServiceRestriction(null);
                  }}
                  className="rounded text-brand-ink"
                />
                <span className="text-sm font-medium text-slate-700">Membru flotant</span>
              </label>
            </div>

            {/* Service restriction (only when floating) */}
            {isFloating && (
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  Restricție serviciu
                </label>
                <select
                  value={serviceRestriction || ''}
                  onChange={(e) => setServiceRestriction(e.target.value || null)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-3 text-sm focus:ring-2 focus:border-focus focus:ring-focus/20 focus:border-brand outline-none focus:outline-none"
                >
                  <option value="">Fără restricție</option>
                  <option value="Dimineata">Doar Dimineața</option>
                  <option value="Seara">Doar Seara</option>
                </select>
              </div>
            )}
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
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-brand rounded-xl hover:bg-brand-deep min-h-12"
            >
              Salvează
            </button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
