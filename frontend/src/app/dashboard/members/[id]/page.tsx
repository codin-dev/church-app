'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { memberApi } from '@/lib/memberApi';
import { familyApi, MemberFamily } from '@/lib/familyApi';
import { hasAnyPermission, CERTIFICATE_STAFF_PERMISSIONS } from '@/lib/access';
import type { MemberStatusValue } from '@/lib/memberStatusChange';
import { Member } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import HistorySection from '@/components/history/HistorySection';
import MemberTagsCard from '@/components/members/tags/MemberTagsCard';
import UpdateRequestDialog from '@/components/members/updateRequest/UpdateRequestDialog';
import MemberDataCards, { MemberNotesCard } from '@/components/members/detail/MemberDataCards';
import EditSectionModal from '@/components/members/detail/EditSectionModal';
import PromoteMemberDialog from '@/components/members/detail/PromoteMemberDialog';
import MemberStatusDialog from '@/components/members/detail/MemberStatusDialog';
import AccountCredentialsModal, { AccountCredentials } from '@/components/members/detail/AccountCredentialsModal';
import MemberHeader from '@/components/members/detail/MemberHeader';
import LeftMemberBanner from '@/components/members/detail/LeftMemberBanner';
import MemberSituationCard from '@/components/members/detail/MemberSituationCard';
import MemberTabs, { type MemberTab } from '@/components/members/detail/MemberTabs';
import MemberFamiliesPanel from '@/components/members/detail/MemberFamiliesPanel';
import MemberStatusHistory from '@/components/members/detail/MemberStatusHistory';
import { MemberCertificatesPanel, MemberDocumentsPanel } from '@/components/members/detail/MemberRecordsPanels';
import type { MemberSection } from '@/lib/memberForm';

type TabId = 'profile' | 'family' | 'documents' | 'certificates' | 'history';
/** The status dialog, closed, or open on a given status (undefined: on the choice step) */
type StatusDialog = { open: false } | { open: true; status?: MemberStatusValue };

export default function MemberDetailPage() {
  const params = useParams();
  const { hasRole, hasPermission } = useAuth();
  // Bumped after an update request, so the tags card shows the tag it put on
  const [tagsVersion, setTagsVersion] = useState(0);
  const [member, setMember] = useState<Member | null>(null);
  const [families, setFamilies] = useState<MemberFamily[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingFamilies, setLoadingFamilies] = useState(false);
  const [tab, setTab] = useState<TabId>('profile');
  const [printingSheet, setPrintingSheet] = useState(false);
  const [accountCredentials, setAccountCredentials] = useState<AccountCredentials | null>(null);
  const [statusDialog, setStatusDialog] = useState<StatusDialog>({ open: false });
  const [statusVersion, setStatusVersion] = useState(0);
  const [showPromoteDialog, setShowPromoteDialog] = useState(false);
  const [showUpdateRequest, setShowUpdateRequest] = useState(false);
  // The card being edited in a modal, if any
  const [editing, setEditing] = useState<MemberSection | null>(null);
  const [toast, setToast] = useState('');

  const can = {
    edit: hasPermission('edit_members'),
    manage: hasPermission('manage_members'),
    letters: hasPermission('issue_letters'),
    certificates: hasAnyPermission(hasPermission, CERTIFICATE_STAFF_PERMISSIONS),
  };

  useEffect(() => {
    loadMember();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadMember = async () => {
    try {
      const response = await memberApi.getById(Number(params.id));
      if (response.success && response.data) {
        setMember(response.data);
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
      if (response.success && response.data) setFamilies(response.data);
    } catch (error) {
      console.error('Failed to load families:', error);
    } finally {
      setLoadingFamilies(false);
    }
  };

  const handlePrintSheet = async () => {
    setPrintingSheet(true);
    try {
      await memberApi.openSheetPdf(member!.id);
    } catch {
      alert('Nu am putut genera fișa membrului. Încercați din nou.');
    } finally {
      setPrintingSheet(false);
    }
  };

  const handleCreateAccount = async () => {
    if (!confirm('Sigur doriți să creați un cont pentru acest membru? Va primi email și parolă temporară.')) return;
    try {
      const response = await memberApi.createAccount(member!.id);
      if (response.success && response.data) {
        setAccountCredentials({ email: response.data.email, password: response.data.temporaryPassword, roleNote: response.data.roleNote });
      }
    } catch {
      alert('Eroare la crearea contului. Este posibil ca membrul să aibă deja un cont.');
    }
  };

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
        <Link href="/dashboard/members" className="text-brand-ink hover:text-brand-deep">Înapoi la listă</Link>
      </div>
    );
  }

  const inactive = member.member_status && member.member_status !== 'active';
  const openStatus = (status?: MemberStatusValue) => setStatusDialog({ open: true, status });
  const tabs: MemberTab<TabId>[] = [
    { id: 'profile', label: 'Profil' },
    { id: 'family', label: families.length > 0 ? `Familie (${families.length})` : 'Familie' },
    ...(hasPermission('manage_documents') ? [{ id: 'documents' as const, label: 'Documente' }] : []),
    ...(hasPermission('view_certificates') ? [{ id: 'certificates' as const, label: 'Adeverințe' }] : []),
    { id: 'history', label: 'Istoric' },
  ];

  return (
    <div>
      <MemberHeader
        member={member}
        printing={printingSheet}
        onPrint={handlePrintSheet}
        can={can}
        onRequestUpdate={() => setShowUpdateRequest(true)}
        onChangeStatus={() => openStatus()}
      />

      {inactive && (
        <LeftMemberBanner
          member={member}
          onFix={can.manage ? () => openStatus(member.member_status as MemberStatusValue) : undefined}
          onReactivate={can.manage ? () => openStatus('active') : undefined}
        />
      )}

      <MemberTabs tabs={tabs} active={tab} onSelect={setTab} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div id={`member-panel-${tab}`} role="tabpanel" aria-labelledby={`member-tab-${tab}`} className="lg:col-span-2 space-y-6">
          {tab === 'profile' && (
            <>
              <MemberDataCards member={member} onEdit={can.edit ? setEditing : undefined} />
              <MemberNotesCard member={member} onEdit={can.edit ? setEditing : undefined} />
            </>
          )}
          {tab === 'family' && <MemberFamiliesPanel families={families} loading={loadingFamilies} />}
          {tab === 'documents' && <MemberDocumentsPanel memberId={member.id} />}
          {tab === 'certificates' && <MemberCertificatesPanel memberId={member.id} canRequest={can.certificates} />}
          {tab === 'history' && (
            <>
              <MemberStatusHistory member={member} version={statusVersion} />
              {hasRole('admin') && <HistorySection record="members" id={member.id} />}
            </>
          )}
        </div>

        <div className="space-y-6">
          <MemberSituationCard
            member={member}
            onChangeStatus={can.manage ? () => openStatus(inactive ? 'active' : undefined) : undefined}
            onPromote={can.manage ? () => setShowPromoteDialog(true) : undefined}
            onCreateAccount={can.manage && !inactive ? handleCreateAccount : undefined}
          />
          <MemberTagsCard key={tagsVersion} memberId={member.id} memberName={member.full_name} />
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

      {statusDialog.open && (
        <MemberStatusDialog
          member={member}
          initialStatus={statusDialog.status}
          onClose={() => setStatusDialog({ open: false })}
          onChanged={message => {
            setStatusDialog({ open: false });
            setToast(message);
            setStatusVersion(v => v + 1);
            loadMember();
          }}
        />
      )}

      {showUpdateRequest && (
        <UpdateRequestDialog
          memberId={member.id}
          memberName={member.full_name}
          onClose={() => setShowUpdateRequest(false)}
          onSent={() => setTagsVersion(version => version + 1)}
        />
      )}

      {accountCredentials && (
        <AccountCredentialsModal
          credentials={accountCredentials}
          onClose={() => { setAccountCredentials(null); loadMember(); }}
        />
      )}

      {toast && (
        <div role="status" className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-md rounded-2xl bg-slate-900 px-5 py-4 text-base text-white shadow-navy sm:bottom-8">
          {toast}
        </div>
      )}
    </div>
  );
}
