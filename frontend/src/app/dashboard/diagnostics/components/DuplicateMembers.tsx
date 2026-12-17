'use client';

import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState } from 'react';
import ContactMenu from '@/components/ui/ContactMenu';
import Link from 'next/link';
import { diagnosticsApi, DuplicateMemberGroup } from '@/lib/api/diagnostics';
import { useAuth } from '@/contexts/AuthContext';
import { CircleCheck, RefreshCw, TriangleAlert, User } from 'lucide-react';

export default function DuplicateMembers() {
  const [loading, setLoading] = useState(false);
  const [hasRun, setHasRun] = useState(false);
  const [duplicates, setDuplicates] = useState<DuplicateMemberGroup[]>([]);
  const [mergingGroupId, setMergingGroupId] = useState<string | null>(null);
  // Only an administrator may merge (the server refuses anyone else); others still see the duplicates
  const { hasRole } = useAuth();
  const canMerge = hasRole('admin');

  const loadDuplicates = async () => {
    setLoading(true);
    try {
      const result = await diagnosticsApi.getDuplicateMembers();
      setDuplicates(result);
      setHasRun(true);
    } catch (error) {
      console.error('Failed to load duplicate members:', error);
      notify.error('Eroare la încărcarea membrilor duplicați');
    } finally {
      setLoading(false);
    }
  };

  const handleMergeMembers = async (keepMemberId: number, removeMemberId: number, groupId: string) => {
    if (!await confirmAction('Unești cele două fișe?', `Fișa cu ID-ul ${removeMemberId} va fi ștearsă. Toate legăturile ei vor trece la fișa cu ID-ul ${keepMemberId}.`, 'Unește fișele', true)) {
      return;
    }

    setMergingGroupId(groupId);
    try {
      const result = await diagnosticsApi.mergeMembers(keepMemberId, removeMemberId);
      notify.success(`Membrii au fost uniți cu succes!\n\n` +
        `Relații transferate: ${result.transferredRelationships}\n` +
        `Cont utilizator transferat: ${result.transferredUser ? 'Da' : 'Nu'}`);

      // Remove the merged group from the list
      setDuplicates(prev => prev.filter(g => g.duplicateId !== groupId));
    } catch (error) {
      console.error('Failed to merge members:', error);
      // The server says why a merge is refused (not a duplicate, the church leader, an account to move)
      notify.error(error instanceof Error && error.message ? error.message : 'Eroare la unirea membrilor');
    } finally {
      setMergingGroupId(null);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ro-RO');
  };

  if (!hasRun) {
    return (
      <div className="text-center py-8">
        <p className="text-slate-600 mb-4">
          Apăsați butonul pentru a găsi membri duplicați (același nume și aceeași dată de naștere).
        </p>
        <button
          onClick={loadDuplicates}
          disabled={loading}
          className="bg-brand text-white px-6 py-3 rounded-xl font-semibold hover:bg-brand-deep disabled:bg-brand-300"
        >
          {loading ? 'Se verifică...' : 'Verifică Membri Duplicați'}
        </button>
      </div>
    );
  }

  if (duplicates.length === 0) {
    return (
      <div className="text-center py-8">
        <div className="bg-green-50 border border-green-200 rounded-lg p-6 inline-block">
          <p className="text-green-800 font-semibold"><CircleCheck className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Nu s-au găsit membri duplicați!</p>
          <p className="text-green-700 text-sm mt-2">Toți membrii sunt unici.</p>
        </div>
        <button
          onClick={loadDuplicates}
          disabled={loading}
          className="mt-4 bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
        >
          <RefreshCw className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Verifică din nou
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-yellow-50 border-l-4 border-yellow-500 p-4">
        <p className="text-sm text-yellow-800">
          <strong>Atenție:</strong> S-au găsit {duplicates.length} {duplicates.length === 1 ? 'membru duplicat' : 'membri duplicați'}.
          Alegeți care membru doriți să păstrați pentru fiecare caz.
        </p>
      </div>

      {duplicates.map((group) => (
        <div key={group.duplicateId} className="border border-slate-300 rounded-2xl p-6 bg-white shadow-sm">
          <div className="mb-4">
            <h3 className="text-lg font-bold text-red-700"><TriangleAlert className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Membri Duplicați</h3>
            <p className="text-sm text-slate-600 mt-1">{group.reason}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {group.members.map((member, index) => (
              <div
                key={member.id}
                className="border border-slate-200 rounded-lg p-4 bg-slate-50 relative"
              >
                <div className="absolute top-2 right-2 flex gap-2">
                  <span className="bg-brand-100 text-brand-ink text-xs px-2 py-1 rounded">
                    Opțiune {index + 1}
                  </span>
                  {member.has_user_account && (
                    <span className="bg-purple-100 text-purple-800 text-xs px-2 py-1 rounded" title="Are cont de utilizator">
                      <User className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Cont
                    </span>
                  )}
                  {member.is_registered_member && (
                    <span className="bg-green-100 text-green-800 text-xs px-2 py-1 rounded" title="Membru înregistrat">
                      ✓ Înregistrat
                    </span>
                  )}
                </div>

                <Link
                  href={`/dashboard/members/${member.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block mb-3 hover:underline"
                >
                  <h4 className="text-lg font-bold text-brand-ink">
                    {member.full_name} →
                  </h4>
                </Link>

                <div className="space-y-2 text-sm">
                  <div>
                    <span className="text-slate-600">Dată naștere:</span>
                    <p className="font-medium">{formatDate(member.birth_date)}</p>
                  </div>

                  {member.email && (
                    <div>
                      <span className="text-slate-600">Email:</span>
                      <ContactMenu kind="email" value={member.email} className="font-medium text-brand-ink" />
                    </div>
                  )}

                  {member.phone_number && (
                    <div>
                      <span className="text-slate-600">Telefon:</span>
                      <ContactMenu kind="phone" value={member.phone_number} className="font-medium text-brand-ink" />
                    </div>
                  )}

                  {member.family_name && (
                    <div>
                      <span className="text-slate-600">Familie:</span>
                      <p className="font-medium">{member.family_name}</p>
                    </div>
                  )}

                  <div className="text-xs text-slate-500 pt-2 border-t">
                    ID Membru: {member.id}
                  </div>
                </div>

                {canMerge && <button
                  onClick={() => {
                    const otherMember = group.members.find(m => m.id !== member.id);
                    if (otherMember) {
                      handleMergeMembers(member.id, otherMember.id, group.duplicateId);
                    }
                  }}
                  disabled={mergingGroupId === group.duplicateId}
                  className="mt-4 w-full bg-green-600 text-white py-2 rounded-lg font-semibold hover:bg-green-700 disabled:bg-slate-300 disabled:cursor-not-allowed"
                >
                  {mergingGroupId === group.duplicateId ? 'Se unește...' : 'Păstrează acest membru'}
                </button>}
              </div>
            ))}
          </div>

          {group.members.length > 2 && (
            <div className="mt-4 bg-brand-50 border border-brand-200 rounded p-3">
              <p className="text-sm text-brand-ink">
                <strong>Notă:</strong> Acest grup conține {group.members.length} membri.
                Va trebui să uniți câte doi membri până rămâne doar unul.
              </p>
            </div>
          )}
        </div>
      ))}

      <div className="text-center pt-4">
        <button
          onClick={loadDuplicates}
          disabled={loading}
          className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
        >
          <RefreshCw className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Verifică din nou
        </button>
      </div>
    </div>
  );
}
