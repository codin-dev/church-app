'use client';

import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { singingGroupsApi, SingingGroup, SingingGroupMember } from '@/lib/api/singingGroups';
import GroupCard from './components/GroupCard';
import GroupFormModal from './components/GroupFormModal';
import MemberFormModal from './components/MemberFormModal';

interface GroupModalState {
  open: boolean;
  group: SingingGroup | null;
}

interface MemberModalState {
  open: boolean;
  groupId: number | null;
  member: SingingGroupMember | null;
}

export default function TrupePage() {
  const [groups, setGroups] = useState<SingingGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [groupModal, setGroupModal] = useState<GroupModalState>({ open: false, group: null });
  const [memberModal, setMemberModal] = useState<MemberModalState>({ open: false, groupId: null, member: null });

  useEffect(() => {
    loadGroups();
  }, []);

  const loadGroups = async () => {
    setLoading(true);
    try {
      const response = await singingGroupsApi.listGroups();
      if (response.success && response.data) {
        setGroups(response.data);
      }
    } catch (error) {
      console.error('Failed to load groups:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveGroup = async (data: { name: string; description: string }) => {
    try {
      if (groupModal.group) {
        await singingGroupsApi.updateGroup(groupModal.group.id, data);
      } else {
        await singingGroupsApi.createGroup(data);
      }
      setGroupModal({ open: false, group: null });
      loadGroups();
    } catch (error) {
      notify.error('Trupa nu a putut fi salvată.');
    }
  };

  const handleDeleteGroup = async (id: number) => {
    if (!await confirmAction('Ștergi trupa?', 'Membrii trupei rămân în evidența bisericii.', 'Șterge trupa', true)) return;
    try {
      await singingGroupsApi.deleteGroup(id);
      loadGroups();
    } catch (error) {
      notify.error('Trupa nu a putut fi ștearsă.');
    }
  };

  const handleSaveMember = async (data: { member_id: number; voice_type: string; is_floating: boolean; service_restriction: string | null }) => {
    if (!memberModal.groupId) return;
    try {
      if (memberModal.member) {
        await singingGroupsApi.updateMember(memberModal.groupId, memberModal.member.id, {
          voice_type: data.voice_type,
          is_floating: data.is_floating,
          service_restriction: data.service_restriction,
        });
      } else {
        await singingGroupsApi.addMember(memberModal.groupId, data);
      }
      setMemberModal({ open: false, groupId: null, member: null });
      loadGroups();
    } catch (error) {
      notify.error('Membrul nu a putut fi salvat.');
    }
  };

  const handleRemoveMember = async (groupId: number, memberId: number) => {
    if (!await confirmAction('Scoți membrul din trupă?', 'Fișa de membru se păstrează.', 'Scoate din trupă', true)) return;
    try {
      await singingGroupsApi.removeMember(groupId, memberId);
      loadGroups();
    } catch (error) {
      notify.error('Membrul nu a putut fi eliminat din trupă.');
    }
  };

  const currentGroup = memberModal.groupId ? groups.find((g) => g.id === memberModal.groupId) : null;
  const existingMemberIds = currentGroup?.members.map((m) => m.member_id) || [];

  return (
    <div>
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink tracking-tight">Trupe de Cântări</h1>
          <p className="text-sm text-slate-500 mt-1">Gestionează trupele și membrii lor</p>
        </div>
        <button
          onClick={() => setGroupModal({ open: true, group: null })}
          className="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-brand rounded-xl hover:bg-brand-deep shadow-sm min-h-12"
        >
          + Adaugă Trupă
        </button>
      </div>

      {loading ? (
        <div className="text-center py-12 text-slate-500">Se încarcă...</div>
      ) : groups.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-slate-500">Nu există trupe. Adaugă prima trupă.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {groups.map((group) => (
            <GroupCard
              key={group.id}
              group={group}
              onEdit={() => setGroupModal({ open: true, group })}
              onDelete={() => handleDeleteGroup(group.id)}
              onAddMember={() => setMemberModal({ open: true, groupId: group.id, member: null })}
              onEditMember={(member) => setMemberModal({ open: true, groupId: group.id, member })}
              onRemoveMember={(memberId) => handleRemoveMember(group.id, memberId)}
            />
          ))}
        </div>
      )}

      <GroupFormModal
        isOpen={groupModal.open}
        onClose={() => setGroupModal({ open: false, group: null })}
        onSave={handleSaveGroup}
        group={groupModal.group}
      />

      <MemberFormModal
        isOpen={memberModal.open}
        onClose={() => setMemberModal({ open: false, groupId: null, member: null })}
        onSave={handleSaveMember}
        existingMember={memberModal.member}
        existingMemberIds={existingMemberIds}
      />
    </div>
  );
}
