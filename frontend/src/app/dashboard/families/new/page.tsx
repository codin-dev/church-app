'use client';

import { FieldError } from '@/components/feedback/FieldError';
import { notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { familyApi } from '@/lib/familyApi';
import { memberApi } from '@/lib/memberApi';
import { Member } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { calculateAge } from '@/lib/dateUtils';
import { spouseFromRecord } from '@/lib/spouseMatch';

export default function NewFamilyPage() {
  const { hasPermission } = useAuth();
  const router = useRouter();
  const [validation, setValidation] = useState('');
  const [loading, setLoading] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [formData, setFormData] = useState({
    familyName: '',
    headOfHouseholdId: 0,
    spouseId: 0,
    spouseName: '',
    childrenIds: [] as number[],
  });

  // Check permissions
  if (!hasPermission('view_members')) {
    return (
      <div className="text-center py-12">
        <h1 className="font-display text-2xl font-semibold text-ink mb-4 tracking-tight">Acces Interzis</h1>
        <p className="text-slate-600">Nu aveți permisiunea de a crea familii.</p>
      </div>
    );
  }

  useEffect(() => {
    loadMembers();
  }, []);

  const loadMembers = async () => {
    setLoadingMembers(true);
    try {
      // Load ALL members (both registered and non-registered) for family creation
      // Parents (head and spouse) should be registered, but children can be either
      const response = await memberApi.getAll({ limit: 1000 });
      if (response.success && response.data) {
        setMembers(response.data.members);
      }
    } catch (error) {
      console.error('Failed to load members:', error);
    } finally {
      setLoadingMembers(false);
    }
  };

  // Auto-generate family name when head is selected
  useEffect(() => {
    if (formData.headOfHouseholdId > 0) {
      const head = members.find(m => m.id === formData.headOfHouseholdId);
      if (head) {
        setFormData(prev => ({
          ...prev,
          familyName: `Familia ${head.last_name}`,
        }));
      }
    }
  }, [formData.headOfHouseholdId, members]);

  // Get head member
  const headMember = members.find(m => m.id === formData.headOfHouseholdId);

  // Spouse must be a registered member of the opposite gender
  const spouseCandidatesFor = (head: Member | undefined) => {
    if (!head) return [];
    const oppositeGender = head.gender === 'M' ? 'F' : 'M';
    return members.filter(m =>
      m.is_registered_member === true &&
      m.id !== head.id &&
      m.gender === oppositeGender
    );
  };

  // The spouse starts from the name written in the head's member record
  const handleHeadChange = (headId: number) => {
    const head = members.find(m => m.id === headId);
    const spouse = spouseFromRecord(head?.spouse_name, spouseCandidatesFor(head));
    setFormData(prev => ({
      ...prev,
      headOfHouseholdId: headId,
      ...spouse,
      childrenIds: prev.childrenIds.filter(id => id !== headId && id !== spouse.spouseId),
    }));
  };

  // Filter children candidates
  const getChildrenCandidates = () => {
    return members.filter(m =>
      m.id !== formData.headOfHouseholdId && // Not the head
      m.id !== formData.spouseId // Not the spouse
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (formData.headOfHouseholdId === 0) {
      setValidation('Vă rugăm să selectați capul de familie');
      return;
    }

    if (formData.spouseId === 0 && formData.childrenIds.length === 0) {
      setValidation('Adaugă soțul, soția sau cel puțin un copil.');
      return;
    }

    setLoading(true);
    try {
      const createData = {
        familyName: formData.familyName,
        headOfHouseholdId: formData.headOfHouseholdId,
        spouseId: formData.spouseId > 0 ? formData.spouseId : undefined,
        spouseName: formData.spouseId === 0 && formData.spouseName.trim() ? formData.spouseName.trim() : undefined,
        childrenIds: formData.childrenIds.length > 0 ? formData.childrenIds : undefined,
      };

      const response = await familyApi.create(createData);
      if (response.success && response.data) {
        notify.success('Familie creată cu succes!');
        router.push(`/dashboard/families/${response.data.id}`);
      }
    } catch (error: any) {
      const errorMsg = error?.response?.data?.message || 'Eroare la crearea familiei';
      notify.error(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleChildToggle = (memberId: number) => {
    setFormData(prev => ({
      ...prev,
      childrenIds: prev.childrenIds.includes(memberId)
        ? prev.childrenIds.filter(id => id !== memberId)
        : [...prev.childrenIds, memberId],
    }));
  };

  // Filter out selected members from available lists
  // Head: only REGISTERED members (must be registered to be head of household)
  const availableForHead = members.filter(m =>
    m.is_registered_member === true &&
    m.id !== formData.spouseId &&
    !formData.childrenIds.includes(m.id)
  );

  // Spouse: opposite gender from head, not already in a family
  const availableForSpouse = spouseCandidatesFor(headMember);

  // Children: not already in a family (as a member), not head, not spouse
  const availableForChildren = getChildrenCandidates();

  if (loadingMembers) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold text-ink mb-6 tracking-tight">Adaugă Familie Nouă</h1>

      <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
        <form onChange={() => setValidation('')} onSubmit={handleSubmit} className="space-y-6">
          {/* Step 1: Head of Household */}
          <div className="border-b pb-6">
            <h2 className="text-xl font-semibold mb-4">Pas 1: Cap de Familie *</h2>
            <div>
              <label htmlFor="new-headOfHouseholdId" className="block text-sm font-semibold text-slate-800 mb-2">
                Selectează Membru
              </label>
              <select id="new-headOfHouseholdId"
                value={formData.headOfHouseholdId}
                onChange={(e) => handleHeadChange(Number(e.target.value))}
                required
                className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              >
                <option value={0}>-- Selectează --</option>
                {availableForHead.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.full_name} ({member.gender === 'M' ? 'M' : 'F'}, {calculateAge(member.birth_date) ?? '-'} ani)
                  </option>
                ))}
              </select>
              <FieldError message={formData.headOfHouseholdId ? '' : validation} />
            </div>

            <div className="mt-4">
              <label htmlFor="new-familyName" className="block text-sm font-semibold text-slate-800 mb-2">
                Nume Familie
              </label>
              <input id="new-familyName"
                type="text"
                value={formData.familyName}
                onChange={(e) => setFormData({ ...formData, familyName: e.target.value })}
                required
                placeholder="ex: Familia Popescu"
                className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              />
            </div>
          </div>

          {/* Step 2: Spouse (Optional) */}
          <div className="border-b pb-6">
            <h2 className="text-xl font-semibold mb-4">Pas 2: Soț/Soție (Opțional)</h2>
            <div>
              <label htmlFor="new-spouseId" className="block text-sm font-semibold text-slate-800 mb-2">
                Selectează Membru
              </label>
              <select id="new-spouseId"
                value={formData.spouseId}
                onChange={(e) => setFormData({ ...formData, spouseId: Number(e.target.value) })}
                className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              >
                <option value={0}>-- Fără soț/soție --</option>
                {availableForSpouse.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.full_name} ({member.gender === 'M' ? 'M' : 'F'}, {calculateAge(member.birth_date) ?? '-'} ani)
                  </option>
                ))}
              </select>
            </div>

            {formData.spouseId === 0 && (
              <div className="mt-4">
                <label htmlFor="new-spouseName" className="block text-sm font-semibold text-slate-800 mb-2">
                  Numele soțului/soției, dacă nu este membru al bisericii
                </label>
                <input id="new-spouseName"
                  type="text"
                  value={formData.spouseName}
                  onChange={(e) => setFormData({ ...formData, spouseName: e.target.value })}
                  maxLength={255}
                  placeholder="ex: Maria Popescu"
                  aria-describedby="new-spouseName-hint"
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
                <p id="new-spouseName-hint" className="mt-2 text-sm text-slate-600">
                  Lăsați gol dacă nu este căsătorit(ă). Numele apare la familie, fără să fie adăugat ca membru.
                </p>
              </div>
            )}
          </div>

          {/* Step 3: Children (Optional) */}
          <div className="pb-6">
            <h2 className="text-xl font-semibold mb-4">Pas 3: Copii (Opțional)</h2>
            <p className="text-sm text-slate-600 mb-4">
              Selectează membrii care sunt copiii acestei familii
            </p>

            <FieldError message={formData.headOfHouseholdId ? validation : ''} />
            {availableForChildren.length === 0 ? (
              <p className="text-slate-500 text-sm">Nu sunt membri disponibili pentru a fi adăugați ca copii.</p>
            ) : (
              <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg p-4 space-y-2">
                {availableForChildren.map((member) => (
                  <label key={member.id} className="flex items-center space-x-3 hover:bg-slate-50 p-2 rounded cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.childrenIds.includes(member.id)}
                      onChange={() => handleChildToggle(member.id)}
                      className="w-4 h-4 text-brand-ink rounded focus:ring-focus"
                    />
                    <span className="text-sm">
                      {member.full_name} ({member.gender === 'M' ? 'M' : 'F'}, {calculateAge(member.birth_date) ?? '-'} ani)
                    </span>
                  </label>
                ))}
              </div>
            )}

            {formData.childrenIds.length > 0 && (
              <div className="mt-3">
                <p className="text-sm text-slate-600">
                  Copii selectați: <span className="font-medium">{formData.childrenIds.length}</span>
                </p>
              </div>
            )}
          </div>

          {/* Validation Message */}
          {formData.headOfHouseholdId > 0 && formData.spouseId === 0 && formData.childrenIds.length === 0 && (
            <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4">
              <p className="text-sm text-yellow-800">
                Adaugă soțul, soția sau cel puțin un copil. pentru a putea fi creată.
              </p>
            </div>
          )}

          {/* Submit Buttons */}
          <div className="flex gap-4 pt-6">
            <button
              type="submit"
              disabled={loading || formData.headOfHouseholdId === 0}
              className="bg-brand text-white px-6 py-2 rounded-xl hover:bg-brand-deep disabled:bg-brand-300 disabled:cursor-not-allowed min-h-12"
            >
              {loading ? 'Se creează...' : 'Creează Familie'}
            </button>
            <button
              type="button"
              onClick={() => router.back()}
              className="bg-surface border border-line-strong text-slate-800 px-6 py-2 rounded-xl hover:bg-slate-50 min-h-12"
            >
              Anulează
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
