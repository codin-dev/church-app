'use client';

import { notify } from '@/components/feedback/feedback';
import { useEffect, useState } from 'react';
import { churchServantsApi, ChurchServant } from '@/lib/api/churchServants';
import { servantTypesApi } from '@/lib/api/servantTypes';
import { memberApi } from '@/lib/memberApi';
import { useAuth } from '@/contexts/AuthContext';
import { listCardClass } from '@/components/ui/ListPageHeader';
import { listFieldClass } from '@/components/ui/ListToolbar';
import { useLeaderWords } from '@/hooks/useLeaderWords';
import { upperFirst, withMain } from '@/lib/leaderWords';

interface SignatoriesCardProps {
  servants: ChurchServant[];
}

/**
 * Who signs the printed documents (member sheet, membership request): the main pastor and the secretary.
 * The main pastor also gets the Pastor principal role, so only an admin can change them.
 */
export default function SignatoriesCard({ servants }: SignatoriesCardProps) {
  const { hasRole } = useAuth();
  const leader = useLeaderWords();
  const canPickPastor = hasRole('admin');
  const [seniorPastorId, setSeniorPastorId] = useState('');
  const [seniorPastorName, setSeniorPastorName] = useState('');
  const [secretaryId, setSecretaryId] = useState('');
  const [members, setMembers] = useState<{ id: number; full_name: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [seniorRoleName, setSeniorRoleName] = useState<string | null>(null);

  const pastors = servants.filter((servant) => servant.signs_documents && servant.leads_church);

  useEffect(() => {
    servantTypesApi.access().then((access) => setSeniorRoleName(access.seniorPastorRoleName)).catch(() => undefined);
    churchServantsApi.getSignatories()
      .then((data) => {
        setSeniorPastorId(data.seniorPastor ? String(data.seniorPastor.id) : '');
        setSeniorPastorName(data.seniorPastor?.full_name ?? '');
        setSecretaryId(data.secretary ? String(data.secretary.id) : '');
      })
      .catch((error) => console.error('Failed to load signatories:', error));
    memberApi.getAll({ isRegistered: true, memberStatus: 'active', limit: 1000, sortBy: 'full_name', sortOrder: 'ASC' })
      .then((response) => setMembers(response.data?.members ?? []))
      .catch((error) => console.error('Failed to load members:', error));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await churchServantsApi.updateSignatories(
        seniorPastorId ? parseInt(seniorPastorId) : null,
        secretaryId ? parseInt(secretaryId) : null
      );
      notify.success('Semnatarii documentelor au fost salvați.');
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Eroare la salvarea semnatarilor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`${listCardClass} mb-6`}>
      <h2 className="text-xl font-semibold text-ink">Semnatari documente</h2>
      <p className="mt-1 mb-4 text-slate-600">
        Numele lor apar la semnături pe fișa membrului și pe cererea de membru.{' '}
        {upperFirst(withMain(leader.the))} primește și {seniorRoleName ? `rolul ${seniorRoleName}` : 'rolul asociat'}.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          {canPickPastor ? (
            <>
              <label htmlFor="signatories-pastor" className="mb-2 block text-sm font-semibold text-slate-800">{withMain(leader.title)}</label>
              <select id="signatories-pastor" value={seniorPastorId} onChange={(e) => setSeniorPastorId(e.target.value)} className={listFieldClass}>
                <option value="">Nimeni ales</option>
                {pastors.map((pastor) => <option key={pastor.id} value={pastor.id}>{pastor.full_name}</option>)}
              </select>
              {pastors.length === 0 && (
                <p className="mt-1 text-sm text-slate-500">Adăugați întâi un slujitor a cărui poziție semnează documente (Setări, Tipuri de slujitori).</p>
              )}
            </>
          ) : (
            <>
              <p className="mb-2 text-sm font-semibold text-slate-800">{withMain(leader.title)}</p>
              <p className="text-ink">
                {pastors.find((pastor) => String(pastor.id) === seniorPastorId)?.full_name || seniorPastorName || 'Nimeni ales'}
              </p>
              <p className="mt-1 text-sm text-slate-500">Doar administratorul îl poate schimba.</p>
            </>
          )}
        </div>
        <div>
          <label htmlFor="signatories-secretary" className="mb-2 block text-sm font-semibold text-slate-800">Secretar</label>
          <select id="signatories-secretary" value={secretaryId} onChange={(e) => setSecretaryId(e.target.value)} className={listFieldClass}>
            <option value="">Nimeni ales</option>
            {members.map((member) => <option key={member.id} value={member.id}>{member.full_name}</option>)}
          </select>
        </div>
      </div>
      <button
        type="button"
        onClick={handleSave}
        disabled={saving}
        className="mt-4 min-h-12 w-full rounded-xl bg-brand px-6 py-2 font-semibold text-white hover:bg-brand-deep disabled:opacity-50 sm:w-auto"
      >
        {saving ? 'Se salvează...' : 'Salvează'}
      </button>
    </div>
  );
}
