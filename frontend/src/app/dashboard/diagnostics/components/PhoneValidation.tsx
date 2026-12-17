'use client';

import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState } from 'react';
import Link from 'next/link';
import { phoneCleanupApi, InvalidPhoneMember } from '@/lib/api/phoneCleanup';

export default function PhoneValidation() {
  const [loading, setLoading] = useState(false);
  const [members, setMembers] = useState<InvalidPhoneMember[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [fixing, setFixing] = useState(false);
  const [hasRun, setHasRun] = useState(false);

  const loadInvalidPhones = async () => {
    setLoading(true);
    try {
      const data = await phoneCleanupApi.getInvalidPhones();
      setMembers(data);
      setHasRun(true);
    } catch (error) {
      console.error('Failed to load invalid phones:', error);
      notify.error('Eroare la încărcarea numerelor de telefon invalide');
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

  const handleFix = async () => {
    if (selectedIds.size === 0) {
      notify.error('Selectați cel puțin un membru');
      return;
    }

    const confirmed = await confirmAction('Corectezi numerele de telefon?', `Numerele selectate (${selectedIds.size}) vor fi salvate în formatul +40XXXXXXXXX.`, 'Corectează');

    if (!confirmed) return;

    setFixing(true);
    try {
      const result = await phoneCleanupApi.fixPhoneNumbers(Array.from(selectedIds));

      if (result.failed > 0) {
        notify.error(`Corecție finalizată:\n${result.fixed} numere corectate\n✗ ${result.failed} erori`);
        console.error('Fix errors:', result.errors);
      } else {
        notify.success(`${result.fixed} numere de telefon au fost corectate cu succes!`);
      }

      // Reload list
      setSelectedIds(new Set());
      await loadInvalidPhones();
    } catch (error: any) {
      console.error('Failed to fix phone numbers:', error);
      notify.error(`Eroare: ${error.message || 'Nu s-au putut corecta numerele de telefon'}`);
    } finally {
      setFixing(false);
    }
  };

  if (!hasRun) {
    return (
      <div className="text-center py-8">
        <p className="text-slate-600 mb-4">
          Verifică dacă există membri cu numere de telefon în format invalid.
        </p>
        <button
          onClick={loadInvalidPhones}
          disabled={loading}
          className="bg-brand text-white px-6 py-2 rounded-xl hover:bg-brand-deep disabled:opacity-50 min-h-12"
        >
          {loading ? 'Se verifică...' : 'Verifică Numere Telefon'}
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
        <h3 className="text-xl font-semibold text-green-900 mb-2">Toate numerele sunt corecte!</h3>
        <p className="text-green-700 mb-4">
          Nu există membri cu numere de telefon în format invalid.
        </p>
        <button
          onClick={loadInvalidPhones}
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
          <span className="font-semibold text-slate-900">{members.length}</span> numere invalide
          {selectedIds.size > 0 && (
            <>
              {' '}
              • <span className="font-semibold text-brand-ink">{selectedIds.size} selectate</span>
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
            onClick={handleFix}
            disabled={fixing || selectedIds.size === 0}
            className="px-4 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium min-h-12"
          >
            {fixing ? 'Se corectează...' : '✓ Corectează formatul'}
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden border border-line">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-slate-50">
            <tr>
              <th className="px-6 py-3 text-left">
                <input
                  type="checkbox"
                  checked={selectedIds.size === members.length && members.length > 0}
                  onChange={handleSelectAll}
                  className="rounded border-slate-300 text-brand-ink focus:ring-focus"
                />
              </th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Nume și Prenume
              </th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Email
              </th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Telefon curent
              </th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Format corectat
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-slate-200">
            {members.map((member) => (
              <tr
                key={member.id}
                className={selectedIds.has(member.id) ? 'bg-brand-50' : 'hover:bg-slate-50'}
              >
                <td className="px-6 py-4">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(member.id)}
                    onChange={() => handleToggleMember(member.id)}
                    className="rounded border-slate-300 text-brand-ink focus:ring-focus"
                  />
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <Link
                    href={`/dashboard/members/${member.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-brand-ink hover:underline"
                  >
                    {member.last_name} {member.first_name} →
                  </Link>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="text-sm text-slate-500">{member.email || '—'}</div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="text-sm font-mono text-red-600">{member.phone_number || '—'}</div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  {member.suggested_fix ? (
                    <div className="text-sm font-mono text-green-600 font-medium">
                      {member.suggested_fix}
                    </div>
                  ) : (
                    <div className="text-sm text-slate-400 italic">Nu se poate corecta</div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 text-center">
        <button
          onClick={loadInvalidPhones}
          className="text-brand-ink hover:underline text-sm"
        >
          Reîmprospătează lista
        </button>
      </div>
    </div>
  );
}
