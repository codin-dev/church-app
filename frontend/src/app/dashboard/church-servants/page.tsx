'use client';

import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { churchServantsApi, ChurchServant, EligibleMember } from '@/lib/api/churchServants';
import { servantTypesApi, ServantType } from '@/lib/api/servantTypes';
import { useAuth } from '@/contexts/AuthContext';
import ListPageHeader, { listCardClass, primaryButtonClass } from '@/components/ui/ListPageHeader';
import ServantsList from '@/components/church-servants/ServantsList';
import { AddServantDialog, ChangePositionDialog } from '@/components/church-servants/ServantDialogs';
import SignatoriesCard from '@/components/church-servants/SignatoriesCard';

export default function ChurchServantsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_members');
  const canViewMembers = hasPermission('view_members');

  const [servants, setServants] = useState<ChurchServant[]>([]);
  const [eligibleMembers, setEligibleMembers] = useState<EligibleMember[]>([]);
  const [types, setTypes] = useState<ServantType[]>([]);
  const [canManageLeaders, setCanManageLeaders] = useState(false);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ChurchServant | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const servantsData = await churchServantsApi.getAllServants();
      setServants(servantsData);

      if (canManage) {
        const eligibleData = await churchServantsApi.getEligibleMembers();
        setEligibleMembers(eligibleData);
        setTypes(await servantTypesApi.list());
        setCanManageLeaders((await servantTypesApi.access()).canManageLeaders);
      }
    } catch (error) {
      console.error('Failed to load church servants:', error);
      notify.error('Eroare la încărcarea slujitorilor');
    } finally {
      setLoading(false);
    }
  };

  const savePosition = async (memberId: number, position: string, successMessage: string) => {
    try {
      const withheld = await churchServantsApi.updateMemberPosition(memberId, position);
      notify.success(withheld ? `${successMessage}\n\n${withheld}` : successMessage);
      setAdding(false);
      setEditing(null);
      await loadData();
    } catch (error) {
      console.error('Failed to save position:', error);
      notify.error(error instanceof Error ? error.message : 'Eroare la salvarea poziției');
    }
  };

  const handleRemoveServant = async (servant: ChurchServant) => {
    if (!await confirmAction('Scoți persoana din lista de slujitori?', `${servant.full_name} va rămâne în evidența bisericii.`, 'Scoate din listă', true)) {
      return;
    }

    try {
      await churchServantsApi.updateMemberPosition(servant.id, null);
      notify.success('Membrul a fost eliminat din lista de slujitori');
      await loadData();
    } catch (error) {
      console.error('Failed to remove servant:', error);
      notify.error(error instanceof Error ? error.message : 'Eroare la eliminarea slujitorului');
    }
  };

  // Leading types are offered only to who may give them
  const offeredTypes = canManageLeaders ? types : types.filter((type) => !type.leadsChurch);

  // Members who are not servants yet
  const availableMembers = eligibleMembers.filter((member) => !member.church_position);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
      </div>
    );
  }

  return (
    <div>
      {canViewMembers && (
        <div className="mb-4">
          <Link href="/dashboard/members" className="inline-flex min-h-12 items-center text-brand-ink hover:underline">
            ← Înapoi la membri
          </Link>
        </div>
      )}

      <ListPageHeader
        title="Slujitori"
        subtitle={canManage
          ? 'Lista slujitorilor bisericii și pozițiile lor'
          : 'Slujitorii bisericii și datele lor de contact'}
        actions={canManage && (
          <button type="button" onClick={() => setAdding(true)} className={primaryButtonClass}>
            <Plus className="h-5 w-5" aria-hidden="true" />
            Adaugă slujitor
          </button>
        )}
      />

      {canManage && <SignatoriesCard servants={servants} />}

      {servants.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm p-8 text-center border border-line">
          <p className="text-slate-600">Nu există slujitori înregistrați momentan</p>
        </div>
      ) : (
        <div className={listCardClass}>
          <ServantsList
            servants={servants}
            canManage={canManage}
            canManageLeaders={canManageLeaders}
            canViewMembers={canViewMembers}
            onChangePosition={setEditing}
            onRemove={handleRemoveServant}
          />
        </div>
      )}

      {adding && (
        <AddServantDialog
          members={availableMembers}
          types={offeredTypes}
          onCancel={() => setAdding(false)}
          onSave={(memberId, position) => savePosition(memberId, position, 'Slujitorul a fost adăugat cu succes!')}
        />
      )}

      {editing && (
        <ChangePositionDialog
          name={editing.full_name}
          gender={editing.gender}
          types={offeredTypes}
          current={editing.church_position}
          onCancel={() => setEditing(null)}
          onSave={(position) => savePosition(editing.id, position, 'Poziția a fost actualizată cu succes!')}
        />
      )}
    </div>
  );
}
