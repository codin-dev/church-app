'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { familyApi, FamilyWithRelationships, FamilyMember } from '@/lib/familyApi';
import { memberApi } from '@/lib/memberApi';
import { Member } from '@/types';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import HistorySection from '@/components/history/HistorySection';
import AddDependentModal from './components/AddDependentModal';
import { Plus, User } from 'lucide-react';

export default function FamilyDetailPage() {
  const { hasPermission, hasRole } = useAuth();
  const params = useParams();
  const router = useRouter();
  const [family, setFamily] = useState<FamilyWithRelationships | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingName, setEditingName] = useState(false);
  const [newFamilyName, setNewFamilyName] = useState('');
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [showChangeHeadModal, setShowChangeHeadModal] = useState(false);
  const [availableMembers, setAvailableMembers] = useState<Member[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [addMemberData, setAddMemberData] = useState({
    memberId: 0,
    relationshipType: 'child' as 'spouse' | 'child',
  });
  const [newHeadId, setNewHeadId] = useState(0);
  const [editingMarriageDate, setEditingMarriageDate] = useState(false);
  const [newMarriageDate, setNewMarriageDate] = useState('');
  const [showAddDependentModal, setShowAddDependentModal] = useState(false);

  const canManageFamily = hasPermission('manage_members');

  // Members can view their own family, admins can view all families
  const canViewFamily = canManageFamily || hasPermission('view_members');

  useEffect(() => {
    if (params.id) {
      loadFamily();
    }
  }, [params.id]);

  const loadFamily = async () => {
    setLoading(true);
    try {
      const familyId = Array.isArray(params.id) ? parseInt(params.id[0], 10) : parseInt(params.id as string, 10);

      if (isNaN(familyId)) {
        console.error('Invalid family ID');
        return;
      }

      const response = await familyApi.getById(familyId);
      if (response.success && response.data) {
        setFamily(response.data);
        setNewFamilyName(response.data.family.family_name);
        setNewMarriageDate(response.data.family.marriage_date || '');
      }
    } catch (error) {
      console.error('Failed to load family:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadAvailableMembers = async () => {
    setLoadingMembers(true);
    try {
      const response = await memberApi.getAll({ limit: 1000, isRegistered: true });
      if (response.success && response.data) {
        // Filter out members already in this family
        const existingMemberIds = family?.members.map(m => m.id) || [];
        const available = response.data.members.filter(m => !existingMemberIds.includes(m.id));
        setAvailableMembers(available);
      }
    } catch (error) {
      console.error('Failed to load members:', error);
    } finally {
      setLoadingMembers(false);
    }
  };

  const handleSaveFamilyName = async () => {
    if (!family || !newFamilyName.trim()) return;

    try {
      await familyApi.updateName(family.family.id, newFamilyName);
      setEditingName(false);
      loadFamily();
      alert('Nume actualizat cu succes');
    } catch (error) {
      alert('Eroare la actualizarea numelui');
    }
  };

  const handleSaveMarriageDate = async () => {
    if (!family) return;

    try {
      await familyApi.updateMarriageDate(family.family.id, newMarriageDate || null);
      setEditingMarriageDate(false);
      loadFamily();
      alert('Data căsătoriei actualizată cu succes');
    } catch (error) {
      alert('Eroare la actualizarea datei căsătoriei');
    }
  };

  const handleAddMember = async () => {
    if (!family || addMemberData.memberId === 0) return;

    try {
      // For spouse, relatedMemberId should be the head of household
      // For child, relatedMemberId should be the head of household (parent)
      const relatedMemberId = family.family.head_of_household_id || undefined;

      await familyApi.addMember(family.family.id, {
        ...addMemberData,
        relatedMemberId,
      });
      setShowAddMemberModal(false);
      setAddMemberData({ memberId: 0, relationshipType: 'child' });
      loadFamily();
      alert('Membru adăugat cu succes');
    } catch (error: any) {
      const errorMsg = error?.response?.data?.message || 'Eroare la adăugarea membrului';
      alert(errorMsg);
    }
  };

  const handleRemoveMember = async (memberId: number, memberName: string) => {
    if (!family) return;

    // Check if trying to remove head
    const member = family.members.find(m => m.id === memberId);
    if (member?.relationship_type === 'head') {
      alert('Nu puteți elimina capul de familie. Schimbați mai întâi capul de familie.');
      return;
    }

    if (!confirm(`Sigur doriți să eliminați pe ${memberName} din această familie?`)) return;

    try {
      await familyApi.removeMember(family.family.id, memberId);
      loadFamily();
      alert('Membru eliminat cu succes');
    } catch (error: any) {
      const errorMsg = error?.response?.data?.message || 'Eroare la eliminarea membrului';
      alert(errorMsg);
    }
  };

  const handleChangeHead = async () => {
    if (!family || newHeadId === 0) return;

    if (!confirm('Sigur doriți să schimbați capul de familie?')) return;

    try {
      await familyApi.updateHead(family.family.id, newHeadId);
      setShowChangeHeadModal(false);
      setNewHeadId(0);
      loadFamily();
      alert('Cap de familie actualizat cu succes');
    } catch (error: any) {
      const errorMsg = error?.response?.data?.message || 'Eroare la actualizarea capului de familie';
      alert(errorMsg);
    }
  };

  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString('ro-RO');
  };

  const calculateAge = (birthDate: string) => {
    return new Date().getFullYear() - new Date(birthDate).getFullYear();
  };

  const getRelationshipBadge = (type: string) => {
    const badges: Record<string, { label: string; className: string }> = {
      head: { label: 'Cap Familie', className: 'bg-purple-100 text-purple-800' },
      spouse: { label: 'Soț/Soție', className: 'bg-pink-100 text-pink-800' },
      child: { label: 'Copil', className: 'bg-brand-100 text-brand-ink' },
    };
    const badge = badges[type] || { label: type, className: 'bg-slate-100 text-slate-800' };
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${badge.className}`}>
        {badge.label}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
      </div>
    );
  }

  if (!family) {
    return (
      <div className="text-center py-12">
        <h1 className="font-display text-2xl font-semibold text-ink mb-4 tracking-tight">Familie nu a fost găsită</h1>
        <Link href="/dashboard/families" className="text-brand-ink hover:text-brand-deep">
          Înapoi la listă
        </Link>
      </div>
    );
  }

  const headMember = family.members.find(m => m.relationship_type === 'head');
  const spouseMember = family.members.find(m => m.relationship_type === 'spouse');
  const childrenMembers = family.members.filter(m => m.relationship_type === 'child');
  const availableFamilyMembers = family.members.filter(m => m.relationship_type !== 'head');

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <div className="flex-1">
          {editingName ? (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newFamilyName}
                onChange={(e) => setNewFamilyName(e.target.value)}
                className="text-3xl font-bold text-slate-900 px-2 py-1 border-2 border-brand rounded"
                autoFocus
              />
              <button
                onClick={handleSaveFamilyName}
                className="bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep min-h-12"
              >
                Salvează
              </button>
              <button
                onClick={() => {
                  setEditingName(false);
                  setNewFamilyName(family.family.family_name);
                }}
                className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
              >
                Anulează
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">{family.family.family_name}</h1>
              {canManageFamily && (
                <button
                  onClick={() => setEditingName(true)}
                  className="text-brand-ink hover:text-brand-deep text-sm"
                >
                  Editează
                </button>
              )}
            </div>
          )}
        </div>
        <button
          onClick={() => router.back()}
          className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
        >
          Înapoi
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Head of Household */}
          {headMember && (
            <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
              <div className="flex justify-between items-start mb-4">
                <h2 className="text-xl font-semibold">Cap de Familie</h2>
                {canManageFamily && (
                  <button
                    onClick={() => {
                      loadAvailableMembers();
                      setShowChangeHeadModal(true);
                    }}
                    className="text-sm text-brand-ink hover:text-brand-deep"
                  >
                    Schimbă Cap de Familie
                  </button>
                )}
              </div>
              <div className="bg-purple-50 p-4 rounded-lg">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    {hasPermission('view_members') ? (
                      <Link
                        href={`/dashboard/members/${headMember.id}`}
                        className="text-lg font-medium text-brand-ink hover:text-brand-deep"
                      >
                        {headMember.full_name}
                      </Link>
                    ) : (
                      <span className="text-lg font-medium text-slate-900">
                        {headMember.full_name}
                      </span>
                    )}
                    <div className="mt-1">
                      {getRelationshipBadge('head')}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 mt-3 text-sm">
                  <div>
                    <span className="text-slate-600">Vârstă:</span>{' '}
                    <span className="font-medium">{calculateAge(headMember.birth_date)} ani</span>
                  </div>
                  <div>
                    <span className="text-slate-600">Email:</span>{' '}
                    <span className="font-medium">{headMember.email || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-600">Telefon:</span>{' '}
                    <span className="font-medium">{headMember.phone_number || 'N/A'}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Spouse */}
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
            <h2 className="text-xl font-semibold mb-4">Soț/Soție</h2>
            {spouseMember ? (
              <div className="bg-pink-50 p-4 rounded-lg">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    {hasPermission('view_members') ? (
                      <Link
                        href={`/dashboard/members/${spouseMember.id}`}
                        className="text-lg font-medium text-brand-ink hover:text-brand-deep"
                      >
                        {spouseMember.full_name}
                      </Link>
                    ) : (
                      <span className="text-lg font-medium text-slate-900">
                        {spouseMember.full_name}
                      </span>
                    )}
                    <div className="mt-1">
                      {getRelationshipBadge('spouse')}
                    </div>
                  </div>
                  {canManageFamily && (
                    <button
                      onClick={() => handleRemoveMember(spouseMember.id, spouseMember.full_name)}
                      className="text-red-600 hover:text-red-800 text-sm"
                    >
                      Elimină
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 mt-3 text-sm">
                  <div>
                    <span className="text-slate-600">Vârstă:</span>{' '}
                    <span className="font-medium">{calculateAge(spouseMember.birth_date)} ani</span>
                  </div>
                  <div>
                    <span className="text-slate-600">Email:</span>{' '}
                    <span className="font-medium">{spouseMember.email || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-600">Telefon:</span>{' '}
                    <span className="font-medium">{spouseMember.phone_number || 'N/A'}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-8">
                <p className="text-slate-500 mb-4">Niciun soț/soție adăugat</p>
                {canManageFamily && (
                  <button
                    onClick={() => {
                      loadAvailableMembers();
                      setAddMemberData({ memberId: 0, relationshipType: 'spouse' });
                      setShowAddMemberModal(true);
                    }}
                    className="bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep min-h-12"
                  >
                    Adaugă Soț/Soție
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Children */}
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-semibold">Copii ({childrenMembers.length})</h2>
              {canManageFamily && (
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      loadAvailableMembers();
                      setAddMemberData({ memberId: 0, relationshipType: 'child' });
                      setShowAddMemberModal(true);
                    }}
                    className="text-sm bg-surface border border-line-strong text-slate-800 px-3 py-1 rounded-xl hover:bg-slate-50"
                  >
                    <User className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Selectează Copil Existent
                  </button>
                  <button
                    onClick={() => setShowAddDependentModal(true)}
                    className="text-sm bg-brand text-white px-3 py-1 rounded-xl hover:bg-brand-deep"
                  >
                    <Plus className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Adaugă Aparținător Nou
                  </button>
                </div>
              )}
            </div>
            {childrenMembers.length === 0 ? (
              <p className="text-center text-slate-500 py-4">Niciun copil adăugat</p>
            ) : (
              <div className="space-y-3">
                {childrenMembers.map((child) => (
                  <div key={child.id} className="bg-brand-50 p-4 rounded-lg">
                    <div className="flex justify-between items-start mb-2">
                      <div>
                        {hasPermission('view_members') ? (
                          <Link
                            href={`/dashboard/members/${child.id}`}
                            className="text-lg font-medium text-brand-ink hover:text-brand-deep"
                          >
                            {child.full_name}
                          </Link>
                        ) : (
                          <span className="text-lg font-medium text-slate-900">
                            {child.full_name}
                          </span>
                        )}
                        <div className="mt-1">
                          {getRelationshipBadge('child')}
                        </div>
                      </div>
                      {canManageFamily && (
                        <button
                          onClick={() => handleRemoveMember(child.id, child.full_name)}
                          className="text-red-600 hover:text-red-800 text-sm"
                        >
                          Elimină
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-3 text-sm">
                      <div>
                        <span className="text-slate-600">Vârstă:</span>{' '}
                        <span className="font-medium">{calculateAge(child.birth_date)} ani</span>
                      </div>
                      <div>
                        <span className="text-slate-600">Email:</span>{' '}
                        <span className="font-medium">{child.email || 'N/A'}</span>
                      </div>
                      <div>
                        <span className="text-slate-600">Telefon:</span>{' '}
                        <span className="font-medium">{child.phone_number || 'N/A'}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {hasRole('admin') && <HistorySection record="families" id={family.family.id} />}
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
            <h2 className="text-xl font-semibold mb-4">Informații Familie</h2>
            <div className="space-y-3 text-sm">
              <div>
                <p className="text-slate-600">Total Membri</p>
                <p className="font-medium text-lg">{family.members.length}</p>
              </div>
              <div>
                <p className="text-slate-600">Data Creare</p>
                <p className="font-medium">{formatDate(family.family.created_at)}</p>
              </div>
              <div className="border-t pt-3 mt-3">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-slate-600">Data Căsătoriei</p>
                  {canManageFamily && !editingMarriageDate && (
                    <button
                      onClick={() => setEditingMarriageDate(true)}
                      className="text-brand-ink hover:text-brand-deep text-xs"
                    >
                      Editează
                    </button>
                  )}
                </div>
                {editingMarriageDate ? (
                  <div className="space-y-2">
                    <input
                      type="date"
                      value={newMarriageDate}
                      onChange={(e) => setNewMarriageDate(e.target.value)}
                      className="w-full px-2 py-1 border border-slate-300 rounded text-sm"
                    />
                    <div className="flex gap-1">
                      <button
                        onClick={handleSaveMarriageDate}
                        className="flex-1 bg-green-600 text-white px-2 py-1 rounded text-xs hover:bg-green-700"
                      >
                        Salvează
                      </button>
                      <button
                        onClick={() => {
                          setEditingMarriageDate(false);
                          setNewMarriageDate(family.family.marriage_date || '');
                        }}
                        className="flex-1 bg-slate-200 text-slate-700 px-2 py-1 rounded text-xs hover:bg-slate-300"
                      >
                        Anulează
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="font-medium">
                    {family.family.marriage_date ? formatDate(family.family.marriage_date) : 'Nu este setată'}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add Member Modal */}
      {showAddMemberModal && (
        <div className="fixed inset-0 bg-slate-950/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg max-w-md w-full">
            <div className="p-6">
              <h2 className="text-2xl font-bold text-slate-900 mb-4">
                Adaugă {addMemberData.relationshipType === 'spouse' ? 'Soț/Soție' : 'Copil'}
              </h2>

              {loadingMembers ? (
                <div className="text-center py-8">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand mx-auto"></div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-800 mb-2">
                      Selectează Membru
                    </label>
                    <select
                      value={addMemberData.memberId}
                      onChange={(e) => setAddMemberData({ ...addMemberData, memberId: Number(e.target.value) })}
                      className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:border-focus focus:ring-focus/20"
                    >
                      <option value={0}>-- Selectează --</option>
                      {availableMembers.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.full_name} ({member.gender === 'M' ? 'M' : 'F'}, {calculateAge(member.birth_date)} ani)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex gap-2 mt-6">
                    <button
                      onClick={handleAddMember}
                      disabled={addMemberData.memberId === 0}
                      className="flex-1 bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep disabled:bg-brand-300 disabled:cursor-not-allowed min-h-12"
                    >
                      Adaugă
                    </button>
                    <button
                      onClick={() => {
                        setShowAddMemberModal(false);
                        setAddMemberData({ memberId: 0, relationshipType: 'child' });
                      }}
                      className="flex-1 bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
                    >
                      Anulează
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Change Head Modal */}
      {showChangeHeadModal && (
        <div className="fixed inset-0 bg-slate-950/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg max-w-md w-full">
            <div className="p-6">
              <h2 className="text-2xl font-bold text-slate-900 mb-4">
                Schimbă Cap de Familie
              </h2>

              {loadingMembers ? (
                <div className="text-center py-8">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand mx-auto"></div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4">
                    <p className="text-sm text-yellow-800">
                      Capul curent va fi transformat în membru normal al familiei.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="id-newHeadId" className="block text-sm font-semibold text-slate-800 mb-2">
                      Selectează Noul Cap de Familie (din membrii actuali ai familiei)
                    </label>
                    <select id="id-newHeadId"
                      value={newHeadId}
                      onChange={(e) => setNewHeadId(Number(e.target.value))}
                      className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:border-focus focus:ring-focus/20"
                    >
                      <option value={0}>-- Selectează --</option>
                      {availableFamilyMembers.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.full_name} ({member.relationship_type === 'spouse' ? 'Soț/Soție' : 'Copil'})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex gap-2 mt-6">
                    <button
                      onClick={handleChangeHead}
                      disabled={newHeadId === 0}
                      className="flex-1 bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep disabled:bg-brand-300 disabled:cursor-not-allowed min-h-12"
                    >
                      Schimbă
                    </button>
                    <button
                      onClick={() => {
                        setShowChangeHeadModal(false);
                        setNewHeadId(0);
                      }}
                      className="flex-1 bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
                    >
                      Anulează
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Dependent Modal */}
      <AddDependentModal
        isOpen={showAddDependentModal}
        onClose={() => setShowAddDependentModal(false)}
        familyId={family?.family.id || 0}
        onSuccess={() => loadFamily()}
      />
    </div>
  );
}
