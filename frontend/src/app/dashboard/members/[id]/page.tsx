'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { memberApi } from '@/lib/memberApi';
import { familyApi, MemberFamily } from '@/lib/familyApi';
import { Member } from '@/types';
import Link from 'next/link';
import { FileText, Mail, Printer } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import HistorySection from '@/components/history/HistorySection';
import MemberTagsCard from '@/components/members/tags/MemberTagsCard';
import UpdateRequestButton from '@/components/members/updateRequest/UpdateRequestButton';
import MemberDataCards, { MemberNotesCard } from '@/components/members/detail/MemberDataCards';
import EditSectionModal from '@/components/members/detail/EditSectionModal';
import PromoteMemberDialog from '@/components/members/detail/PromoteMemberDialog';
import MemberStatusDialog from '@/components/members/detail/MemberStatusDialog';
import AccountCredentialsModal, { AccountCredentials } from '@/components/members/detail/AccountCredentialsModal';
import type { MemberSection } from '@/lib/memberForm';

export default function MemberDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { hasRole, hasPermission } = useAuth();
  // Bumped after an update request, so the tags card shows the tag it put on
  const [tagsVersion, setTagsVersion] = useState(0);
  const [member, setMember] = useState<Member | null>(null);
  const [families, setFamilies] = useState<MemberFamily[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingFamilies, setLoadingFamilies] = useState(false);

  useEffect(() => {
    loadMember();
  }, []);

  const loadMember = async () => {
    try {
      const response = await memberApi.getById(Number(params.id));
      if (response.success && response.data) {
        setMember(response.data);
        // Load families after member is loaded
        loadFamilies(response.data.id);
      }
    } catch (error) {
      console.error('Failed to load member:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadFamilies = async (memberId: number) => {
    setLoadingFamilies(true);
    try {
      const response = await familyApi.getFamiliesByMember(memberId);
      if (response.success && response.data) {
        setFamilies(response.data);
      }
    } catch (error) {
      console.error('Failed to load families:', error);
    } finally {
      setLoadingFamilies(false);
    }
  };

  const formatDate = (date: string | Date | null | undefined) => {
    if (!date) return 'N/A';
    return new Date(date).toLocaleDateString('ro-RO');
  };

  const getRelationshipLabel = (type: string) => {
    const labels: Record<string, string> = {
      head: 'Cap de familie',
      spouse: 'Soț/Soție',
      child: 'Copil',
      parent: 'Părinte',
    };
    return labels[type] || type;
  };

  const [printingSheet, setPrintingSheet] = useState(false);

  const handlePrintSheet = async () => {
    setPrintingSheet(true);
    try {
      await memberApi.openSheetPdf(member!.id);
    } catch (error) {
      alert('Nu am putut genera fișa membrului. Încercați din nou.');
    } finally {
      setPrintingSheet(false);
    }
  };

  const [accountCredentials, setAccountCredentials] = useState<AccountCredentials | null>(null);

  const handleCreateAccount = async () => {
    if (!confirm('Sigur doriți să creați un cont pentru acest membru? Va primi email și parolă temporară.')) return;

    try {
      const response = await memberApi.createAccount(member!.id);
      if (response.success && response.data) {
        setAccountCredentials({
          email: response.data.email,
          password: response.data.temporaryPassword,
          roleNote: response.data.roleNote
        });
      }
    } catch (error) {
      alert('Eroare la crearea contului. Este posibil ca membrul să aibă deja un cont.');
    }
  };

  const [showMoveDialog, setShowMoveDialog] = useState(false);
  const [showPromoteDialog, setShowPromoteDialog] = useState(false);
  // The card being edited in a modal, if any
  const [editing, setEditing] = useState<MemberSection | null>(null);
  const canEdit = hasPermission('edit_members');

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
      </div>
    );
  }

  if (!member) {
    return (
      <div className="text-center py-12">
        <h1 className="font-display text-2xl font-semibold text-ink mb-4 tracking-tight">Membru nu a fost găsit</h1>
        <Link href="/dashboard/members" className="text-brand-ink hover:text-brand-deep">
          Înapoi la listă
        </Link>
      </div>
    );
  }

  const isInactive = member.member_status && member.member_status !== 'active';

  const getMemberStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      active: 'Activ',
      transfer: 'Transferat',
      excluded: 'Exclus',
      deceased: 'Decedat',
      manual: 'Inactiv',
    };
    return labels[status] || 'Activ';
  };

  const getMemberStatusColor = (status: string) => {
    const colors: Record<string, { bg: string; text: string }> = {
      active: { bg: 'bg-green-100', text: 'text-green-800' },
      transfer: { bg: 'bg-brand-100', text: 'text-brand-ink' },
      excluded: { bg: 'bg-red-100', text: 'text-red-800' },
      deceased: { bg: 'bg-slate-400', text: 'text-white' },
      manual: { bg: 'bg-orange-100', text: 'text-orange-800' },
    };
    return colors[status] || colors.active;
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-6 flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <h1 className={`text-3xl font-bold ${isInactive ? 'text-red-600 line-through decoration-2' : 'text-slate-900'}`}>
            {member.full_name}
          </h1>
          {isInactive && (
            <span className={`px-3 py-1 rounded-full text-sm font-medium ${getMemberStatusColor(member.member_status).bg} ${getMemberStatusColor(member.member_status).text}`}>
              {getMemberStatusLabel(member.member_status)}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handlePrintSheet}
            disabled={printingSheet}
            className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12 disabled:opacity-60"
          >
            <Printer className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />
            {printingSheet ? 'Se generează...' : 'Printează fișa'}
          </button>
          {hasPermission('edit_members') && (
            <UpdateRequestButton
              memberId={member.id}
              memberName={member.full_name}
              phone={member.phone_number}
              email={member.email}
              onSent={() => setTagsVersion(version => version + 1)}
            />
          )}
          {hasPermission('issue_letters') && (
            <Link
              href={`/dashboard/letters/new?memberId=${member.id}`}
              className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12 inline-flex items-center"
            >
              <Mail className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />
              Scrisoare nouă
            </Link>
          )}
          {canEdit && (
            <Link
              href={`/dashboard/members/${member.id}/edit`}
              className="bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep min-h-12"
            >
              Editează pas cu pas
            </Link>
          )}
          <button
            onClick={() => router.back()}
            className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
          >
            Înapoi
          </button>
        </div>
      </div>

      {/* Inactive Member Warning */}
      {isInactive && (
        <div className="bg-red-50 border-l-4 border-red-500 p-4 mb-6">
          <div className="flex">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5 text-red-400" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="ml-3">
              <h3 className="text-sm font-medium text-red-800">Membru Inactiv</h3>
              <div className="mt-2 text-sm text-red-700">
                <p>Acest membru nu mai este activ în biserică. Status: <strong>{getMemberStatusLabel(member.member_status)}</strong></p>
                {member.left_date && <p className="mt-1">Data: {formatDate(member.left_date)}</p>}
                {member.reason_for_leaving && <p className="mt-1">Motiv: {member.reason_for_leaving}</p>}
                {member.transfer_to_church && <p className="mt-1">Transferat la: {member.transfer_to_church}</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <MemberDataCards member={member} onEdit={canEdit ? setEditing : undefined} />


          {/* Family Section */}
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
            <h2 className="text-xl font-semibold mb-4">Familii</h2>
            {loadingFamilies ? (
              <div className="flex justify-center py-4">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand"></div>
              </div>
            ) : families.length === 0 ? (
              <p className="text-slate-500 text-sm">Acest membru nu aparține niciunei familii.</p>
            ) : (
              <div className="space-y-3">
                {families.map((family) => (
                  <Link
                    key={family.id}
                    href={`/dashboard/families/${family.id}`}
                    className="block p-4 bg-slate-50 rounded-lg hover:bg-slate-100 transition"
                  >
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="font-medium text-slate-900">{family.family_name}</p>
                        <p className="text-sm text-slate-600">
                          {getRelationshipLabel(family.relationship_type)} • {family.member_count} {family.member_count === 1 ? 'membru' : 'membri'}
                        </p>
                      </div>
                      <svg
                        className="w-5 h-5 text-slate-400"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M9 5l7 7-7 7"
                        />
                      </svg>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Inactive Member Details */}
          {isInactive && (
            <div className="bg-red-50 rounded-lg shadow p-6 border border-red-200">
              <h2 className="text-xl font-semibold mb-4 text-red-800">Detalii Plecare</h2>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-red-600">Status</p>
                  <p className="font-medium text-red-900">{getMemberStatusLabel(member.member_status)}</p>
                </div>
                {member.left_date && (
                  <div>
                    <p className="text-sm text-red-600">Data Plecării</p>
                    <p className="font-medium text-red-900">{formatDate(member.left_date)}</p>
                  </div>
                )}
                {member.reason_for_leaving && (
                  <div className="col-span-2">
                    <p className="text-sm text-red-600">Motiv</p>
                    <p className="font-medium text-red-900">{member.reason_for_leaving}</p>
                  </div>
                )}
                {member.transfer_to_church && (
                  <div className="col-span-2">
                    <p className="text-sm text-red-600">Biserică Transfer</p>
                    <p className="font-medium text-red-900">{member.transfer_to_church}</p>
                  </div>
                )}
                {member.left_notes && (
                  <div className="col-span-2">
                    <p className="text-sm text-red-600">Note Suplimentare</p>
                    <p className="font-medium text-red-900 whitespace-pre-wrap">{member.left_notes}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          <MemberNotesCard member={member} onEdit={canEdit ? setEditing : undefined} />

          {hasRole('admin') && <HistorySection record="members" id={member.id} />}
        </div>

        <div className="space-y-6">
          <MemberTagsCard key={tagsVersion} memberId={member.id} memberName={member.full_name} />

          <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
            <h2 className="text-xl font-semibold mb-4">Status</h2>
            <div className="space-y-3">
              <div>
                <p className="text-sm text-slate-600 mb-1">Status Membru</p>
                <span
                  className={`px-3 py-1 rounded-full text-sm font-medium ${getMemberStatusColor(member.member_status || 'active').bg} ${getMemberStatusColor(member.member_status || 'active').text}`}
                >
                  {getMemberStatusLabel(member.member_status || 'active')}
                </span>
              </div>
              <div>
                <p className="text-sm text-slate-600 mb-1">Tip Membru</p>
                <span
                  className={`px-3 py-1 rounded-full text-sm font-medium ${
                    member.is_registered_member
                      ? 'bg-purple-100 text-purple-800'
                      : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  {member.is_registered_member ? 'Membru Înregistrat' : 'Aparținător'}
                </span>
              </div>
              <div>
                <p className="text-sm text-slate-600 mb-1">Status Cont</p>
                {member.user_id ? (
                  <div>
                    <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-green-100 text-green-800">
                      ✓ Cont revendicat
                    </span>
                    {member.roles && member.roles.length > 0 && (
                      <div className="mt-2">
                        <p className="text-xs text-slate-600 mb-1">Roluri:</p>
                        <div className="flex gap-1 flex-wrap">
                          {member.roles.map((roleName) => (
                            <span key={roleName} className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-brand-100 text-brand-ink">
                              {roleName}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-slate-100 text-slate-800">
                    Fără cont
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
            <h2 className="text-xl font-semibold mb-4">Acțiuni Rapide</h2>
            <div className="space-y-2">
              <Link
                href={`/dashboard/certificates/request?memberId=${member.id}`}
                className="block w-full bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep text-sm text-center min-h-12"
              >
                Solicită Adeverință
              </Link>
              <Link
                href={`/dashboard/requests?memberId=${member.id}`}
                className="block w-full bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 text-sm text-center min-h-12"
              >
                Vezi Adeverințe
              </Link>
              <Link
                href={`/dashboard/members/${member.id}/documents`}
                className="block w-full bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep text-sm text-center min-h-12"
              >
                <FileText className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Documente
              </Link>
              {member.email && !member.user_id && (
                <button
                  onClick={handleCreateAccount}
                  className="w-full bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep text-sm min-h-12"
                >
                  Creează Cont
                </button>
              )}
              {!member.is_registered_member && (
                <button
                  onClick={() => setShowPromoteDialog(true)}
                  className="w-full bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep text-sm min-h-12"
                >
                  Promovează la Membru Înregistrat
                </button>
              )}
              <button
                onClick={() => setShowMoveDialog(true)}
                className="w-full bg-surface border border-red-200 text-red-700 px-4 py-2 rounded-xl hover:bg-red-50 text-sm min-h-12"
              >
                Actualizează Status Membru
              </button>
            </div>
          </div>
        </div>
      </div>

      {editing && (
        <EditSectionModal
          member={member}
          section={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); loadMember(); }}
          onPromote={() => { setEditing(null); setShowPromoteDialog(true); }}
        />
      )}

      {showPromoteDialog && (
        <PromoteMemberDialog
          memberId={member.id}
          onClose={() => setShowPromoteDialog(false)}
          onPromoted={() => { setShowPromoteDialog(false); loadMember(); }}
        />
      )}

      {showMoveDialog && <MemberStatusDialog memberId={member.id} onClose={() => setShowMoveDialog(false)} />}

      {accountCredentials && (
        <AccountCredentialsModal
          credentials={accountCredentials}
          onClose={() => { setAccountCredentials(null); loadMember(); }}
        />
      )}
    </div>
  );
}
