'use client';

import { useState, useEffect, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { singingGroupsApi, SingingGroupSchedule, SingingGroup } from '@/lib/api/singingGroups';
import { schedulesApi, MemberUnavailability } from '@/lib/api/schedules';
import ScheduleGrid from './components/ScheduleGrid';
import ScheduleStats from './components/ScheduleStats';
import { API_BASE } from '@/lib/apiBase';

export default function SingingGroupSchedulePage() {
  const params = useParams();
  const router = useRouter();
  const scheduleId = Number(params.id);

  const [schedule, setSchedule] = useState<SingingGroupSchedule | null>(null);
  const [groups, setGroups] = useState<SingingGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingImage, setExportingImage] = useState(false);
  const [unavailabilities, setUnavailabilities] = useState<MemberUnavailability[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean; title: string; message: string; onConfirm: () => void;
  }>({ isOpen: false, title: '', message: '', onConfirm: () => {} });

  useEffect(() => {
    loadData();
  }, [scheduleId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [schedRes, groupsRes] = await Promise.all([
        singingGroupsApi.getSchedule(scheduleId),
        singingGroupsApi.listGroups(),
      ]);
      if (schedRes.success && schedRes.data) setSchedule(schedRes.data);
      if (groupsRes.success && groupsRes.data) {
        setGroups(groupsRes.data);
        // Fetch unavailabilities for all members in groups
        if (schedRes.success && schedRes.data) {
          const memberIds = [...new Set(groupsRes.data.flatMap(g => g.members.map(m => m.member_id)))];
          if (memberIds.length > 0) {
            const startDate = schedRes.data.start_date.slice(0, 10);
            const endDate = schedRes.data.end_date.slice(0, 10);
            const unavRes = await schedulesApi.getUnavailabilities(memberIds, startDate, endDate);
            if (unavRes.success && unavRes.data) setUnavailabilities(unavRes.data);
          }
        }
      }
    } catch (error) {
      console.error('Failed to load:', error);
    } finally {
      setLoading(false);
    }
  };

  const allMembers = useMemo(() => {
    const seen = new Set<number>();
    const result: { id: number; name: string }[] = [];
    for (const group of groups) {
      for (const member of group.members) {
        if (!seen.has(member.member_id)) {
          seen.add(member.member_id);
          result.push({ id: member.member_id, name: member.member_name });
        }
      }
    }
    return result.sort((a, b) => a.name.localeCompare(b.name, 'ro'));
  }, [groups]);

  const handleRegenerate = async () => {
    setConfirmDialog({
      isOpen: true,
      title: 'Atenție',
      message: 'Regenerezi programarea? Toate modificările manuale vor fi pierdute.',
      onConfirm: async () => {
        setConfirmDialog(prev => ({ ...prev, isOpen: false }));
        setRegenerating(true);
        try {
          await singingGroupsApi.generateSlots(scheduleId);
          loadData();
        } catch (error) {
          console.error('Failed to regenerate:', error);
        } finally {
          setRegenerating(false);
        }
      },
    });
  };

  const handleChangeGroup = async (slotId: number, groupId: number) => {
    try {
      await singingGroupsApi.updateSlotGroup(scheduleId, slotId, groupId);
      loadData();
    } catch (error) {
      console.error('Failed to update slot:', error);
    }
  };

  const handleCreateOverride = async (slotId: number, originalMemberId: number, replacementMemberId: number | null) => {
    try {
      await singingGroupsApi.createOverride(scheduleId, {
        slot_id: slotId,
        original_member_id: originalMemberId,
        replacement_member_id: replacementMemberId,
      });
      loadData();
    } catch (error) {
      console.error('Failed to create override:', error);
    }
  };

  const handleDeleteOverride = async (overrideId: number) => {
    try {
      await singingGroupsApi.deleteOverride(scheduleId, overrideId);
      loadData();
    } catch (error) {
      console.error('Failed to delete override:', error);
    }
  };

  const handleAddExtra = async (slotId: number, memberId: number) => {
    try {
      await singingGroupsApi.addSlotExtra(scheduleId, { slot_id: slotId, member_id: memberId });
      loadData();
    } catch (error) {
      console.error('Failed to add extra:', error);
    }
  };

  const handleDeleteExtra = async (extraId: number) => {
    try {
      await singingGroupsApi.deleteSlotExtra(scheduleId, extraId);
      loadData();
    } catch (error) {
      console.error('Failed to delete extra:', error);
    }
  };

  const handleStatusChange = async (status: string) => {
    const messages: Record<string, { title: string; message: string }> = {
      approved: { title: 'Aprobă Programarea', message: 'Sigur doriți să aprobați această programare?' },
      draft: { title: 'Revenire la Ciornă', message: 'Sigur doriți să reveniți la ciornă?' },
    };
    const msg = messages[status] || { title: 'Confirmare', message: 'Sigur doriți să continuați?' };

    setConfirmDialog({
      isOpen: true,
      title: msg.title,
      message: msg.message,
      onConfirm: async () => {
        setConfirmDialog(prev => ({ ...prev, isOpen: false }));
        try {
          await singingGroupsApi.updateScheduleStatus(scheduleId, status);
          loadData();
        } catch (error) {
          console.error('Failed to update status:', error);
        }
      },
    });
  };

  const handleDelete = async () => {
    setConfirmDialog({
      isOpen: true,
      title: 'Șterge Programarea',
      message: 'Sigur doriți să ștergeți această programare? Acțiunea nu poate fi anulată.',
      onConfirm: async () => {
        setConfirmDialog(prev => ({ ...prev, isOpen: false }));
        try {
          await singingGroupsApi.deleteSchedule(scheduleId);
          router.push('/dashboard/cantari/programari');
        } catch (error) {
          console.error('Failed to delete:', error);
        }
      },
    });
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    const token = localStorage.getItem('accessToken');
    try {
      const response = await fetch(`${API_BASE}/singing-groups/schedules/${scheduleId}/export/pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Exportul a eșuat');
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `programare-cantari-${scheduleId}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      alert('Eroare la exportul PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportImage = async () => {
    setExportingImage(true);
    const token = localStorage.getItem('accessToken');
    try {
      const response = await fetch(`${API_BASE}/singing-groups/schedules/${scheduleId}/export/image`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Exportul a eșuat');
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `programare-cantari-${scheduleId}.png`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      alert('Eroare la exportul imaginii.');
    } finally {
      setExportingImage(false);
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('ro-RO', { day: '2-digit', month: 'long', year: 'numeric' });
  };

  const getStatusBadge = (status: string) => {
    const config: Record<string, { bg: string; text: string; label: string }> = {
      draft: { bg: 'bg-slate-100', text: 'text-slate-700', label: 'Ciornă' },
      approved: { bg: 'bg-green-100', text: 'text-green-800', label: 'Aprobat' },
      archived: { bg: 'bg-slate-100', text: 'text-slate-500', label: 'Arhivat' },
    };
    const c = config[status] || { bg: 'bg-slate-100', text: 'text-slate-500', label: status };
    return (
      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${c.bg} ${c.text}`}>
        {c.label}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand" />
      </div>
    );
  }

  if (!schedule) {
    return (
      <div className="text-center py-12">
        <p className="text-slate-500">Programarea nu a fost găsită.</p>
        <button
          onClick={() => router.push('/dashboard/cantari/programari')}
          className="mt-4 text-brand-ink hover:text-brand-deep text-sm"
        >
          Înapoi la programări
        </button>
      </div>
    );
  }

  const isDraft = schedule.status === 'draft';

  return (
    <div>
      {/* Header */}
      <div className="mb-6">
        <button
          onClick={() => router.push('/dashboard/cantari/programari')}
          className="text-brand-ink hover:text-brand-deep text-sm mb-2 inline-block"
        >
          &larr; Înapoi la programări
        </button>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-ink tracking-tight">{schedule.title}</h1>
              {getStatusBadge(schedule.status)}
            </div>
            <p className="text-slate-500 text-sm mt-1">
              {formatDate(schedule.start_date)} — {formatDate(schedule.end_date)}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            {isDraft && (
              <button
                onClick={() => handleStatusChange('approved')}
                className="bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep transition text-sm font-medium min-h-12"
              >
                Aprobă
              </button>
            )}
            {isDraft && (
              <button
                onClick={handleRegenerate}
                disabled={regenerating}
                className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 transition text-sm font-medium disabled:opacity-50 min-h-12"
              >
                {regenerating ? 'Se regenerează...' : 'Regenerare'}
              </button>
            )}
            {schedule.status === 'approved' && (
              <button
                onClick={() => handleStatusChange('draft')}
                className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 transition text-sm font-medium min-h-12"
              >
                Revino la ciornă
              </button>
            )}
            <button
              onClick={handleExportImage}
              disabled={exportingImage}
              className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 transition text-sm font-medium disabled:opacity-70 flex items-center gap-2 min-h-12"
            >
              {exportingImage ? (
                <>
                  <div className="animate-spin h-3.5 w-3.5 border-2 border-slate-400 border-t-transparent rounded-full" />
                  Se exportă...
                </>
              ) : 'Export Imagine'}
            </button>
            <button
              onClick={handleExportPdf}
              disabled={exportingPdf}
              className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 transition text-sm font-medium disabled:opacity-70 flex items-center gap-2 min-h-12"
            >
              {exportingPdf ? (
                <>
                  <div className="animate-spin h-3.5 w-3.5 border-2 border-slate-400 border-t-transparent rounded-full" />
                  Se exportă...
                </>
              ) : 'Export PDF'}
            </button>
            <button
              onClick={handleDelete}
              className="bg-surface border border-red-200 text-red-700 px-4 py-2 rounded-xl hover:bg-red-50 transition text-sm font-medium min-h-12"
            >
              Șterge
            </button>
          </div>
        </div>
      </div>

      {/* Grid */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden border border-line">
        <ScheduleGrid
          slots={schedule.slots || []}
          overrides={schedule.overrides || []}
          extras={schedule.extras || []}
          groups={groups}
          allMembers={allMembers}
          unavailabilities={unavailabilities}
          isDraft={isDraft}
          onChangeGroup={handleChangeGroup}
          onCreateOverride={handleCreateOverride}
          onDeleteOverride={handleDeleteOverride}
          onAddExtra={handleAddExtra}
          onDeleteExtra={handleDeleteExtra}
        />
      </div>

      {/* Stats */}
      {schedule.slots && schedule.slots.length > 0 && (
        <ScheduleStats schedule={schedule} groups={groups} />
      )}

      {/* Confirmation Modal */}
      {confirmDialog.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50">
          <div className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full mx-4">
            <h3 className="text-lg font-bold text-slate-900 mb-2">{confirmDialog.title}</h3>
            <p className="text-slate-600 mb-6">{confirmDialog.message}</p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setConfirmDialog(prev => ({ ...prev, isOpen: false }))}
                className="px-4 py-2 text-slate-800 bg-surface border border-line-strong rounded-xl hover:bg-slate-50 min-h-12"
              >
                Anulează
              </button>
              <button
                onClick={confirmDialog.onConfirm}
                className="px-4 py-2 text-white bg-brand rounded-xl hover:bg-brand-deep min-h-12"
              >
                Confirmă
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
