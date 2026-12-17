'use client';

import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState } from 'react';
import ContactMenu from '@/components/ui/ContactMenu';
import Link from 'next/link';
import { api } from '@/lib/api';

interface AdultDependent {
  id: number;
  first_name: string;
  last_name: string;
  full_name: string;
  birth_date: string;
  age: number;
  gender: string;
  email: string | null;
  phone_number: string | null;
  member_status: string;
  is_registered_member: boolean;
  created_at: string;
  family_id: number | null;
  family_name: string | null;
  family_head_name: string | null;
}

export default function AdultDependents() {
  const [loading, setLoading] = useState(false);
  const [members, setMembers] = useState<AdultDependent[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [marking, setMarking] = useState(false);
  const [hasRun, setHasRun] = useState(false);

  const loadAdultDependents = async () => {
    setLoading(true);
    try {
      const response = await api.get<any>('/diagnostics/members/adult-dependents');
      setMembers(response.data);
      setHasRun(true);
    } catch (error) {
      console.error('Failed to load adult dependents:', error);
      notify.error('Eroare la încărcarea aparținătorilor adulți');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectAll = () => {
    if (selectedIds.size === members.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(members.map((m) => m.id)));
    }
  };

  const handleToggleMember = (id: number) => {
    const newSelected = new Set(selectedIds);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedIds(newSelected);
  };

  const handleMarkInactive = async () => {
    if (selectedIds.size === 0) {
      notify.error('Selectați cel puțin un membru');
      return;
    }

    const confirmed = await confirmAction('Marchezi persoanele selectate ca inactive?', `Persoane selectate: ${selectedIds.size}. Vor avea statusul „Inactiv (Manual)” pentru că au devenit majore.`, 'Marchează ca inactive');

    if (!confirmed) return;

    setMarking(true);
    try {
      const result = await api.post<{ updated: number }>('/diagnostics/members/mark-inactive', {
        memberIds: Array.from(selectedIds),
      });

      const updated = result.data?.updated || selectedIds.size;
      notify.success(`${updated} aparținători marcați ca inactivi cu succes!`);

      // Reload list
      setSelectedIds(new Set());
      await loadAdultDependents();
    } catch (error: any) {
      console.error('Failed to mark members inactive:', error);
      const errorMsg = error?.response?.data?.message || 'Nu s-au putut marca membrii ca inactivi';
      notify.error(`Eroare: ${errorMsg}`);
    } finally {
      setMarking(false);
    }
  };

  if (!hasRun) {
    return (
      <div className="text-center py-8">
        <p className="text-slate-600 mb-4">
          Verifică aparținătorii (membri neînregistrați) care au devenit adulți (18+ ani).
        </p>
        <button
          onClick={loadAdultDependents}
          disabled={loading}
          className="bg-brand text-white px-6 py-2 rounded-xl hover:bg-brand-deep disabled:opacity-50 min-h-12"
        >
          {loading ? 'Se verifică...' : 'Verifică Aparținători Adulți'}
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
      </div>
    );
  }

  if (members.length === 0) {
    return (
      <div className="bg-green-50 border border-green-200 rounded-lg p-8 text-center">
        <div className="text-green-600 text-5xl mb-4">✓</div>
        <h3 className="text-xl font-semibold text-green-900 mb-2">Nu există aparținători adulți!</h3>
        <p className="text-green-700 mb-4">
          Toți aparținătorii sunt sub 18 ani sau deja marcați ca inactivi.
        </p>
        <button
          onClick={loadAdultDependents}
          className="text-brand-ink hover:underline text-sm"
        >
          Verifică din nou
        </button>
      </div>
    );
  }

  return (
    <div>
      {/* Stats and Actions */}
      <div className="bg-white rounded-2xl shadow-sm p-4 mb-4 flex items-center justify-between border border-line">
        <div className="text-sm text-slate-600">
          <span className="font-semibold text-slate-900">{members.length}</span> aparținători adulți
          {selectedIds.size > 0 && (
            <>
              {' '}
              • <span className="font-semibold text-brand-ink">{selectedIds.size} selectați</span>
            </>
          )}
        </div>

        <div className="flex gap-2">
          <button
            onClick={handleSelectAll}
            className="px-4 py-2 border border-slate-300 rounded-xl hover:bg-slate-50 text-sm min-h-12"
          >
            {selectedIds.size === members.length ? 'Deselectează tot' : 'Selectează tot'}
          </button>

          <button
            onClick={handleMarkInactive}
            disabled={marking || selectedIds.size === 0}
            className="px-4 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium min-h-12"
          >
            {marking ? 'Se marchează...' : `Marchează ${selectedIds.size > 0 ? `(${selectedIds.size})` : ''} ca Inactivi`}
          </button>
        </div>
      </div>

      {/* Info Box */}
      <div className="bg-brand-50 border border-brand-200 rounded-lg p-4 mb-4">
        <p className="text-sm text-brand-ink">
          <strong>Notă:</strong> Acești membri au fost adăugați ca aparținători (copii) dar au acum 18+ ani.
          Ar trebui fie înregistrați ca membri activi, fie marcați ca inactivi dacă nu mai frecventează biserica.
        </p>
      </div>

      {/* Members Table */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden border border-line">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-slate-50">
            <tr>
              <th className="px-4 py-3 text-left">
                <input
                  type="checkbox"
                  checked={selectedIds.size === members.length && members.length > 0}
                  onChange={handleSelectAll}
                  className="rounded border-slate-300"
                />
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">
                Nume
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">
                Vârstă
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">
                Familie
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">
                Contact
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {members.map((member) => (
              <tr
                key={member.id}
                className={`hover:bg-slate-50 ${selectedIds.has(member.id) ? 'bg-brand-50' : ''}`}
              >
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(member.id)}
                    onChange={() => handleToggleMember(member.id)}
                    className="rounded border-slate-300"
                  />
                </td>
                <td className="px-4 py-3">
                  <Link
                    href={`/dashboard/members/${member.id}`}
                    className="text-brand-ink hover:underline font-medium"
                  >
                    {member.full_name}
                  </Link>
                  <div className="text-xs text-slate-500">
                    {member.gender === 'M' ? '♂' : '♀'} • Născut: {new Date(member.birth_date).toLocaleDateString('ro-RO')}
                  </div>
                </td>
                <td className="px-4 py-3 text-sm">
                  <span className="font-semibold text-slate-900">{Math.floor(member.age)} ani</span>
                </td>
                <td className="px-4 py-3 text-sm">
                  {member.family_id ? (
                    <>
                      <Link
                        href={`/dashboard/families/${member.family_id}`}
                        className="text-brand-ink hover:underline"
                      >
                        {member.family_name}
                      </Link>
                      {member.family_head_name && (
                        <div className="text-xs text-slate-500">Șef: {member.family_head_name}</div>
                      )}
                    </>
                  ) : (
                    <span className="text-slate-400">-</span>
                  )}
                </td>
                <td className="px-4 py-3 text-sm text-slate-600">
                  {member.phone_number && (
                    <div className="text-xs"><ContactMenu kind="phone" value={member.phone_number} icon className="text-slate-600" /></div>
                  )}
                  {member.email && (
                    <div className="text-xs"><ContactMenu kind="email" value={member.email} icon className="text-slate-600" /></div>
                  )}
                  {!member.phone_number && !member.email && (
                    <span className="text-slate-400">Fără contact</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
