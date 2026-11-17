'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { memberApi } from '@/lib/memberApi';
import { familyApi, MemberFamily } from '@/lib/familyApi';
import { Member } from '@/types';
import Link from 'next/link';
import { ClipboardList, FileText, Mail, Printer, TriangleAlert } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import HistorySection from '@/components/history/HistorySection';
import MemberTagsCard from '@/components/members/tags/MemberTagsCard';
import UpdateRequestButton from '@/components/members/updateRequest/UpdateRequestButton';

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

  const getMaritalStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      S: 'Necăsătorit/ă',
      M: 'Căsătorit/ă',
      W: 'Văduv/ă',
      D: 'Divorțat/ă',
    };
    return labels[status] || status;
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

  const [showAccountModal, setShowAccountModal] = useState(false);
  const [accountCredentials, setAccountCredentials] = useState<{ email: string; password: string; roleNote: string | null } | null>(null);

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
        setShowAccountModal(true);
      }
    } catch (error) {
      alert('Eroare la crearea contului. Este posibil ca membrul să aibă deja un cont.');
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    alert(`${label} copiat în clipboard!`);
  };

  const [showMoveDialog, setShowMoveDialog] = useState(false);
  const [moveData, setMoveData] = useState({
    status: 'manual' as 'active' | 'transfer' | 'manual' | 'deceased' | 'excluded',
    reason: '',
    transferToChurch: '',
    notes: '',
  });

  const [showPromoteDialog, setShowPromoteDialog] = useState(false);
  const [promoteData, setPromoteData] = useState({
    memberSince: new Date().toISOString().split('T')[0], // Today's date
    memberMethod: '' as '' | 'B' | 'T',
    baptismDate: '',
  });

  const handleUpdateMemberStatus = async () => {
    if (!moveData.reason || moveData.reason.trim().length === 0) {
      alert('Vă rugăm să specificați un motiv.');
      return;
    }

    if (moveData.status === 'transfer' && (!moveData.transferToChurch || moveData.transferToChurch.trim().length === 0)) {
      alert('Vă rugăm să specificați biserica de transfer.');
      return;
    }

    const confirmationMessage = moveData.status === 'active'
      ? 'Sigur doriți să reactivați acest membru? Contul său va fi reactivat.'
      : 'Sigur doriți să actualizați statusul acestui membru? Contul său va fi blocat dacă statusul nu este activ.';
    if (!confirm(confirmationMessage)) return;

    try {
      const response = await memberApi.updateMemberStatus(member!.id, moveData);
      if (response.success) {
        alert('Statusul membrului a fost actualizat cu succes.');
        router.push('/dashboard/members');
      }
    } catch (error) {
      alert('Eroare la actualizarea statusului membrului.');
    }
  };

  const handlePromoteMember = async () => {
    try {
      const data: any = {};

      // Only include fields that have values
      if (promoteData.memberSince) {
        data.memberSince = promoteData.memberSince;
      }
      if (promoteData.memberMethod) {
        data.memberMethod = promoteData.memberMethod;
      }
      if (promoteData.baptismDate) {
        data.baptismDate = promoteData.baptismDate;
      }

      const response = await memberApi.promoteMember(member!.id, data);
      if (response.success) {
        alert('Membrul a fost promovat cu succes la Membru Înregistrat!');
        setShowPromoteDialog(false);
        loadMember(); // Refresh member data
      }
    } catch (error: any) {
      const errorMsg = error?.response?.data?.message || 'Eroare la promovarea membrului.';
      alert(errorMsg);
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
          <Link
            href={`/dashboard/members/${member.id}/edit`}
            className="bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep min-h-12"
          >
            Editare
          </Link>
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
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
            <h2 className="text-xl font-semibold mb-4">Informații Personale</h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-slate-600">Prenume</p>
                <p className="font-medium">{member.first_name}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Nume</p>
                <p className="font-medium">{member.last_name}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Data Nașterii</p>
                <p className="font-medium">{formatDate(member.birth_date)}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Gen</p>
                <p className="font-medium">{member.gender === 'M' ? 'Masculin' : 'Feminin'}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Stare Civilă</p>
                <p className="font-medium">{getMaritalStatusLabel(member.marital_status)}</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
            <h2 className="text-xl font-semibold mb-4">Contact</h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-slate-600">Email</p>
                <p className="font-medium">{member.email || 'N/A'}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Telefon</p>
                <p className="font-medium">{member.phone_number || 'N/A'}</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
            <h2 className="text-xl font-semibold mb-4">Adresă</h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-slate-600">Oraș</p>
                <p className="font-medium">{member.address_city || 'N/A'}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Stradă</p>
                <p className="font-medium">{member.address_street || 'N/A'}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Număr</p>
                <p className="font-medium">{member.address_street_no || 'N/A'}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Bloc</p>
                <p className="font-medium">{member.address_block_no || 'N/A'}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Scară</p>
                <p className="font-medium">{member.address_stairway || 'N/A'}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Etaj</p>
                <p className="font-medium">{member.address_floor || 'N/A'}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Apartament</p>
                <p className="font-medium">{member.address_appartment_no || 'N/A'}</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
            <h2 className="text-xl font-semibold mb-4">Informații Biserică</h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-slate-600">Data Botezului</p>
                <p className="font-medium">{member.baptism_date || 'N/A'}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Biserica Botezului</p>
                <p className="font-medium">{member.baptism_church || 'N/A'}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Botezat De</p>
                <p className="font-medium">{member.baptised_by || 'N/A'}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Membru Din</p>
                <p className="font-medium">{formatDate(member.member_since)}</p>
              </div>
              <div>
                <p className="text-sm text-slate-600">Metoda Intrare</p>
                <p className="font-medium">
                  {member.member_method === 'B' ? 'Botez' : member.member_method === 'T' ? 'Transfer' : 'N/A'}
                </p>
              </div>
            </div>
          </div>

          {member.marital_status === 'M' && (member.spouse_name || member.spouse_religion) && (
            <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
              <h2 className="text-xl font-semibold mb-4">Informații Soț/Soție</h2>
              <div className="grid grid-cols-2 gap-4">
                {member.spouse_name && (
                  <div>
                    <p className="text-sm text-slate-600">Nume Soț/Soție</p>
                    <p className="font-medium">{member.spouse_name}</p>
                  </div>
                )}
                {member.spouse_religion && (
                  <div>
                    <p className="text-sm text-slate-600">Religia Soț/Soție</p>
                    <p className="font-medium">{member.spouse_religion}</p>
                  </div>
                )}
              </div>
            </div>
          )}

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

          {member.notes && (
            <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
              <h2 className="text-xl font-semibold mb-4">Note</h2>
              <p className="text-slate-700 whitespace-pre-wrap">{member.notes}</p>
            </div>
          )}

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

      {/* Promote Member Dialog */}
      {showPromoteDialog && (
        <div className="fixed inset-0 bg-slate-950/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h3 className="text-xl font-semibold mb-4">Promovează la Membru Înregistrat</h3>

            <p className="text-sm text-slate-600 mb-4">
              Acest membru va fi marcat ca membru înregistrat al bisericii.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  Membru Din *
                </label>
                <input
                  type="date"
                  value={promoteData.memberSince}
                  onChange={(e) => setPromoteData({ ...promoteData, memberSince: e.target.value })}
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <p className="text-xs text-slate-500 mt-1">Data de la care este membru înregistrat (implicit: azi)</p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  Metodă Intrare (opțional)
                </label>
                <select
                  value={promoteData.memberMethod}
                  onChange={(e) => setPromoteData({ ...promoteData, memberMethod: e.target.value as '' | 'B' | 'T' })}
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- Selectează --</option>
                  <option value="B">Botez</option>
                  <option value="T">Transfer</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  Data Botezului (opțional)
                </label>
                <input
                  type="text"
                  value={promoteData.baptismDate}
                  onChange={(e) => setPromoteData({ ...promoteData, baptismDate: e.target.value })}
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="ex: 2023-12-25"
                />
                <p className="text-xs text-slate-500 mt-1">Lăsați gol dacă nu este cunoscut sau deja completat</p>
              </div>
            </div>

            <div className="flex gap-2 mt-6">
              <button
                onClick={handlePromoteMember}
                className="flex-1 bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep min-h-12"
              >
                Promovează
              </button>
              <button
                onClick={() => setShowPromoteDialog(false)}
                className="flex-1 bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
              >
                Anulează
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Update Member Status Dialog */}
      {showMoveDialog && (
        <div className="fixed inset-0 bg-slate-950/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h3 className="text-xl font-semibold mb-4">Actualizează Status Membru</h3>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  Status *
                </label>
                <select
                  value={moveData.status}
                  onChange={(e) => setMoveData({ ...moveData, status: e.target.value as any })}
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:border-focus focus:ring-focus/20"
                >
                  <option value="active">Activ</option>
                  <option value="transfer">Transfer</option>
                  <option value="excluded">Exclus (disciplinar)</option>
                  <option value="deceased">Decedat</option>
                  <option value="manual">Manual/Altul</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  Motiv *
                </label>
                <input
                  type="text"
                  value={moveData.reason}
                  onChange={(e) => setMoveData({ ...moveData, reason: e.target.value })}
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:border-focus focus:ring-focus/20"
                  placeholder="Specificați motivul..."
                />
              </div>

              {moveData.status === 'transfer' && (
                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1">
                    Biserică Transfer *
                  </label>
                  <input
                    type="text"
                    value={moveData.transferToChurch}
                    onChange={(e) => setMoveData({ ...moveData, transferToChurch: e.target.value })}
                    className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:border-focus focus:ring-focus/20"
                    placeholder="Numele bisericii"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  Note (opțional)
                </label>
                <textarea
                  value={moveData.notes}
                  onChange={(e) => setMoveData({ ...moveData, notes: e.target.value })}
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:border-focus focus:ring-focus/20"
                  rows={3}
                  placeholder="Note suplimentare..."
                />
              </div>
            </div>

            <div className="flex gap-2 mt-6">
              <button
                onClick={handleUpdateMemberStatus}
                className="flex-1 bg-surface border border-red-200 text-red-700 px-4 py-2 rounded-xl hover:bg-red-50 min-h-12"
              >
                Actualizează
              </button>
              <button
                onClick={() => setShowMoveDialog(false)}
                className="flex-1 bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
              >
                Anulează
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Account Credentials Modal */}
      {showAccountModal && accountCredentials && (
        <div className="fixed inset-0 bg-slate-950/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg max-w-md w-full">
            <div className="p-6">
              <div className="flex justify-between items-start mb-4">
                <h2 className="text-xl font-bold text-green-900">✓ Cont Creat cu Succes!</h2>
                <button
                  onClick={() => {
                    setShowAccountModal(false);
                    setAccountCredentials(null);
                    loadMember(); // Refresh to show account status
                  }}
                  className="text-slate-400 hover:text-slate-600"
                >
                  ✕
                </button>
              </div>

              <p className="text-sm text-slate-600 mb-4">
                Contul a fost creat cu succes. Salvați aceste credențiale și trimiteți-le membrului.
              </p>

              <div className="space-y-4">
                <div className="bg-slate-50 p-4 rounded-lg">
                  <div className="flex justify-between items-center mb-2">
                    <label className="text-sm font-medium text-slate-700">Email</label>
                    <button
                      onClick={() => copyToClipboard(accountCredentials.email, 'Email')}
                      className="text-brand-ink hover:text-brand-deep text-xs font-medium"
                    >
                      <ClipboardList className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Copiază
                    </button>
                  </div>
                  <p className="font-mono text-sm bg-white p-2 rounded border border-slate-200 break-all">
                    {accountCredentials.email}
                  </p>
                </div>

                <div className="bg-slate-50 p-4 rounded-lg">
                  <div className="flex justify-between items-center mb-2">
                    <label className="text-sm font-medium text-slate-700">Parolă Temporară</label>
                    <button
                      onClick={() => copyToClipboard(accountCredentials.password, 'Parola')}
                      className="text-brand-ink hover:text-brand-deep text-xs font-medium"
                    >
                      <ClipboardList className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Copiază
                    </button>
                  </div>
                  <p className="font-mono text-sm bg-white p-2 rounded border border-slate-200 break-all">
                    {accountCredentials.password}
                  </p>
                </div>
              </div>

              <div className="mt-6 bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                <p className="text-xs text-yellow-800">
                  <TriangleAlert className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" /><strong>Important:</strong> Membrul trebuie să își schimbe parola la prima autentificare.
                </p>
              </div>
              {accountCredentials.roleNote && (
                <div className="mt-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <p className="text-sm text-slate-800">{accountCredentials.roleNote}</p>
                </div>
              )}

              <div className="mt-6 flex gap-2">
                <button
                  onClick={() => {
                    copyToClipboard(`Email: ${accountCredentials.email}\nParolă: ${accountCredentials.password}`, 'Credențiale');
                  }}
                  className="flex-1 bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep min-h-12"
                >
                  Copiază Ambele
                </button>
                <button
                  onClick={() => {
                    setShowAccountModal(false);
                    setAccountCredentials(null);
                    loadMember();
                  }}
                  className="flex-1 bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
                >
                  Închide
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
