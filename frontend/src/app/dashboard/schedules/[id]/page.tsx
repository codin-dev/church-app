'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { schedulesApi, Schedule, ScheduleRoleType } from '@/lib/api/schedules';
import { ministryRolesApi } from '@/lib/api/ministryRoles';
import ScheduleGrid, { PoolMembersMap } from './components/ScheduleGrid';
import ScheduleStats from './components/ScheduleStats';
import AIChatFAB from '@/components/ai-chat/AIChatFAB';
import '../scheduleAIChatConfig';
import { API_BASE } from '@/lib/apiBase';

export default function ScheduleDetailPage() {
  const params = useParams();
  const router = useRouter();
  const scheduleId = parseInt(params.id as string);

  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [poolMembers, setPoolMembers] = useState<PoolMembersMap>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingImage, setExportingImage] = useState(false);
  const [activeTab, setActiveTab] = useState<'schedule' | 'stats'>('schedule');
  const [unavailableKeys, setUnavailableKeys] = useState<Set<string>>(new Set());
  const [confirmDialog, setConfirmDialog] = useState<{ isOpen: boolean, message: string, title: string, onConfirm: () => void }>({ isOpen: false, message: '', title: '', onConfirm: () => { } });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const [scheduleRes, roleTypesRes] = await Promise.all([
        schedulesApi.getById(scheduleId),
        schedulesApi.getRoleTypes(),
      ]);

      if (!scheduleRes.success || !scheduleRes.data) {
        setError('Programarea nu a fost găsită.');
        return;
      }

      const sched = scheduleRes.data;
      setSchedule(sched);

      // Load members for each role type in the person pool
      const pool: PoolMembersMap = {};
      const roleTypesList = roleTypesRes.data || [];

      await Promise.all(
        sched.config.roleTypes.map(async (rt) => {
          const fullRt = roleTypesList.find((r) => r.id === rt.id);
          if (fullRt?.ministry_role_id) {
            try {
              const membersRes = await ministryRolesApi.getMembersByRole(fullRt.ministry_role_id);
              if (membersRes.success && membersRes.data) {
                const poolIds = new Set(sched.config.personPool[String(rt.id)] || []);
                pool[String(rt.id)] = membersRes.data
                  .filter((m) => poolIds.size === 0 || poolIds.has(m.id))
                  .map((m) => ({ id: m.id, name: m.full_name }))
                  .sort((a, b) => a.name.localeCompare(b.name, 'ro'));
              }
            } catch {
              // fallback: build from slots
            }
          }
        })
      );

      // Add members from slots that might be missing from role API
      if (sched.slots) {
        for (const slot of sched.slots) {
          if (slot.member_id && slot.member_name) {
            const key = String(slot.role_type_id);
            if (!pool[key]) pool[key] = [];
            if (!pool[key].find((m) => m.id === slot.member_id)) {
              pool[key].push({ id: slot.member_id, name: slot.member_name });
            }
          }
        }
        for (const key of Object.keys(pool)) {
          pool[key].sort((a, b) => a.name.localeCompare(b.name, 'ro'));
        }
      }

      setPoolMembers(pool);

      // Fetch unavailabilities for all pool members
      const allMemberIds = new Set<number>();
      for (const members of Object.values(pool)) {
        for (const m of members) allMemberIds.add(m.id);
      }
      if (allMemberIds.size > 0) {
        try {
          const unavRes = await schedulesApi.getUnavailabilities(
            [...allMemberIds],
            sched.start_date.slice(0, 10),
            sched.end_date.slice(0, 10)
          );
          if (unavRes.success && unavRes.data) {
            const keys = new Set<string>();
            for (const u of unavRes.data) {
              const dateKey = u.unavailable_date.slice(0, 10);
              if (u.service_label) {
                // Service-specific unavailability
                keys.add(`${u.member_id}_${dateKey}_${u.service_label}`);
              } else {
                // Whole-day unavailability
                keys.add(`${u.member_id}_${dateKey}`);
              }
            }
            setUnavailableKeys(keys);
          }
        } catch {
          // Non-critical, continue without unavailability data
        }
      }
    } catch (err) {
      console.error('Failed to load schedule:', err);
      setError('Eroare la încărcarea programării.');
    } finally {
      setLoading(false);
    }
  };

  const handleSlotChange = useCallback(
    async (slotId: number, memberId: number | null) => {
      try {
        const res = await schedulesApi.updateSlot(scheduleId, slotId, memberId);
        if (res.success) {
          setSchedule((prev) => {
            if (!prev?.slots) return prev;
            return {
              ...prev,
              slots: prev.slots.map((s) => {
                if (s.id === slotId) {
                  const memberName =
                    memberId !== null
                      ? poolMembers[String(s.role_type_id)]?.find((m) => m.id === memberId)?.name || ''
                      : undefined;
                  return { ...s, member_id: memberId, member_name: memberName };
                }
                return s;
              }),
            };
          });
        }
      } catch (err) {
        console.error('Failed to update slot:', err);
        alert('Eroare la salvarea modificării.');
      }
    },
    [scheduleId, poolMembers]
  );

  const handleReshuffle = async () => {
    setConfirmDialog({
      isOpen: true,
      title: 'Atenție',
      message: 'Regenerezi programarea? Toate modificările manuale vor fi pierdute.',
      onConfirm: async () => {
        setConfirmDialog({ ...confirmDialog, isOpen: false });
        setActionLoading(true);
        try {
          const res = await schedulesApi.generate(scheduleId);
          if (res.success) {
            await loadData(false);
          } else {
            alert('Eroare la regenerarea programării.');
          }
        } catch {
          alert('Eroare la regenerarea programării.');
        } finally {
          setActionLoading(false);
        }
      }
    });
  };

  const handleApprove = async () => {
    setConfirmDialog({
      isOpen: true,
      title: 'Aprobă Programarea',
      message: 'Sigur doriți să aprobați această programare?',
      onConfirm: async () => {
        setConfirmDialog({ ...confirmDialog, isOpen: false });
        setActionLoading(true);
        try {
          const res = await schedulesApi.updateStatus(scheduleId, 'published');
          if (res.success) {
            setSchedule((prev) => (prev ? { ...prev, status: 'published' } : prev));
          }
        } catch {
          alert('Eroare la aprobarea programării.');
        } finally {
          setActionLoading(false);
        }
      }
    });
  };

  const handleDelete = async () => {
    setConfirmDialog({
      isOpen: true,
      title: 'Șterge Programarea',
      message: 'Sigur doriți să ștergeți această programare?',
      onConfirm: async () => {
        setConfirmDialog({ ...confirmDialog, isOpen: false });
        setActionLoading(true);
        try {
          const res = await schedulesApi.delete(scheduleId);
          if (res.success) router.push('/dashboard/schedules');
        } catch {
          alert('Eroare la ștergerea programării.');
        } finally {
          setActionLoading(false);
        }
      }
    });
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    const token = localStorage.getItem('accessToken');
    try {
      const response = await fetch(`${API_BASE}/schedules/${scheduleId}/export/pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Exportul a eșuat');
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'programare.pdf';
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      alert('Eroare la exportul programării.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportImage = async () => {
    setExportingImage(true);
    const token = localStorage.getItem('accessToken');
    try {
      const response = await fetch(`${API_BASE}/schedules/${scheduleId}/export/image`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Exportul a eșuat');
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `programare-${scheduleId}.png`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      alert('Eroare la exportul imaginii.');
    } finally {
      setExportingImage(false);
    }
  };

  const formatDate = (dateStr: string) => {
    // Handle both "2026-03-01" and "2026-03-01T00:00:00.000Z" formats
    const normalized = dateStr.slice(0, 10) + 'T12:00:00';
    return new Date(normalized).toLocaleDateString('ro-RO', { day: '2-digit', month: 'long', year: 'numeric' });
  };

  const getStatusBadge = (status: Schedule['status']) => {
    const styles: Record<string, string> = {
      draft: 'bg-slate-100 text-slate-800',
      published: 'bg-green-100 text-green-800',
      archived: 'bg-slate-100 text-slate-500 italic',
    };
    const labels: Record<string, string> = { draft: 'Ciornă', published: 'Publicat', archived: 'Arhivat' };
    return (
      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${styles[status] || ''}`}>
        {labels[status] || status}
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

  if (error || !schedule) {
    return (
      <div className="text-center py-12">
        <p className="text-slate-500">{error || 'Programarea nu a fost găsită.'}</p>
        <button onClick={() => router.push('/dashboard/schedules')} className="mt-4 text-brand-ink hover:text-brand-deep text-sm">
          Înapoi la lista programărilor
        </button>
      </div>
    );
  }

  const isDraft = schedule.status === 'draft';

  return (
    <div>
      {/* Header */}
      <div className="mb-6">
        <button onClick={() => router.push('/dashboard/schedules')} className="text-brand-ink hover:text-brand-deep text-sm mb-2 inline-block">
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
              <button onClick={handleApprove} disabled={actionLoading} className="bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep transition text-sm font-medium disabled:opacity-50 min-h-12">
                Aprobă
              </button>
            )}
            {isDraft && (
              <button onClick={handleReshuffle} disabled={actionLoading} className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 transition text-sm font-medium disabled:opacity-50 min-h-12">
                {actionLoading ? 'Se regenerează...' : 'Regenerare'}
              </button>
            )}
            <button onClick={handleExportImage} disabled={exportingImage} className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 transition text-sm font-medium disabled:opacity-70 flex items-center gap-2 min-h-12">
              {exportingImage ? (
                <>
                  <div className="animate-spin h-3.5 w-3.5 border-2 border-slate-400 border-t-transparent rounded-full" />
                  Se exportă...
                </>
              ) : 'Export Imagine'}
            </button>
            <button onClick={handleExportPdf} disabled={exportingPdf} className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 transition text-sm font-medium disabled:opacity-70 flex items-center gap-2 min-h-12">
              {exportingPdf ? (
                <>
                  <div className="animate-spin h-3.5 w-3.5 border-2 border-slate-400 border-t-transparent rounded-full" />
                  Se exportă...
                </>
              ) : 'Export PDF'}
            </button>
            <button
              onClick={() => router.push(`/dashboard/schedules/new?from=${scheduleId}`)}
              title="Creează o programare nouă cu aceleași setări: zile, tipuri slujiri, persoane, reguli și distribuție. Perioada și datele trebuie completate din nou."
              className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 transition text-sm font-medium min-h-12"
            >
              Duplică setări
            </button>
            <button onClick={handleDelete} disabled={actionLoading} className="bg-surface border border-red-200 text-red-700 px-4 py-2 rounded-xl hover:bg-red-50 transition text-sm font-medium disabled:opacity-50 min-h-12">
              Șterge
            </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 mb-4 border-b border-slate-200">
        <button
          onClick={() => setActiveTab('schedule')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
            activeTab === 'schedule'
              ? 'border-brand text-brand-ink'
              : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
          }`}
        >
          Programare
        </button>
        <button
          onClick={() => setActiveTab('stats')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
            activeTab === 'stats'
              ? 'border-brand text-brand-ink'
              : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
          }`}
        >
          Statistici
        </button>
      </div>

      {/* Tab content */}
      <div>
        {activeTab === 'schedule' && (
          <ScheduleGrid schedule={schedule} poolMembers={poolMembers} unavailableKeys={unavailableKeys} onSlotChange={handleSlotChange} />
        )}
        {activeTab === 'stats' && (
          <ScheduleStats schedule={schedule} />
        )}
      </div>

      {/* AI Chat FAB */}
      <AIChatFAB module="schedules" contextId={String(scheduleId)} onDataUpdate={() => loadData(false)} />

      {/* Confirmation Modal */}
      {confirmDialog.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50">
          <div className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full mx-4">
            <h3 className="text-lg font-bold text-slate-900 mb-2">{confirmDialog.title}</h3>
            <p className="text-slate-600 mb-6">{confirmDialog.message}</p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setConfirmDialog({ ...confirmDialog, isOpen: false })}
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
