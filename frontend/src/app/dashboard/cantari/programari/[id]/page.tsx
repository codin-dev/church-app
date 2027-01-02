'use client';

import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { singingApi, SingingSchedule, TeamView } from '@/lib/api/singing';
import TeamGenerator from '../new/TeamGenerator';
import TeamReview from '../TeamReview';
import { API_BASE } from '@/lib/apiBase';

export default function SingingSchedulePage() {
  const params = useParams();
  const router = useRouter();
  const scheduleId = Number(params.id);

  const [schedule, setSchedule] = useState<SingingSchedule | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [edit, setEdit] = useState<TeamView>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingImage, setExportingImage] = useState(false);
  useEffect(() => { loadData(); }, [scheduleId]);

  async function loadData() {
    try {
      const { data } = await singingApi.getSchedule(scheduleId);
      if (data) { setSchedule(data); setEdit(undefined); }
    } catch { notify.error('Nu am putut încărca programarea.'); }
    finally { setLoading(false); }
  }

  async function save() {
    if (!edit || !schedule?.config.teamPlan) return;
    setSaving(true);
    try {
      await singingApi.save(schedule.title, schedule.config.teamPlan, edit, schedule);
      await loadData();
    } catch (e) { notify.error(e instanceof Error ? e.message : 'Nu am putut salva programarea.'); }
    finally { setSaving(false); }
  }

  const handleStatusChange = async (status: string) => {
    const approve = status === 'approved';
    if (!await confirmAction(
      approve ? 'Aprobi programarea?' : 'Revii la ciornă?', '', approve ? 'Aprobă' : 'Revino la ciornă',
    )) return;
    try {
      await singingApi.updateScheduleStatus(scheduleId, status);
      loadData();
    } catch (error) {
      console.error('Failed to update status:', error);
    }
  };

  const handleDelete = async () => {
    if (!await confirmAction('Ștergi programarea?', 'După ștergere, nu o mai poți recupera.', 'Șterge programarea', true)) return;
    try {
      await singingApi.deleteSchedule(scheduleId);
      router.push('/dashboard/cantari/programari');
    } catch (error) {
      console.error('Failed to delete:', error);
    }
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    const token = localStorage.getItem('accessToken');
    try {
      const response = await fetch(`${API_BASE}/singing/schedules/${scheduleId}/export/pdf`, {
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
      notify.error('Eroare la exportul PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportImage = async () => {
    setExportingImage(true);
    const token = localStorage.getItem('accessToken');
    try {
      const response = await fetch(`${API_BASE}/singing/schedules/${scheduleId}/export/image`, {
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
      notify.error('Eroare la exportul imaginii.');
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
      published: { bg: 'bg-green-100', text: 'text-green-800', label: 'Publicat' },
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
  if (regenerating && isDraft && schedule.config.teamPlan) {
    return <TeamGenerator draft={schedule} onCancel={() => setRegenerating(false)} onSaved={async () => {
      setRegenerating(false);
      setLoading(true);
      setSchedule(null);
      await loadData();
      setLoading(false);
      window.scrollTo(0, 0);
    }}/>;
  }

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
            {isDraft && !edit && (
              <button
                onClick={() => handleStatusChange('approved')}
                className="bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep transition text-sm font-medium min-h-12"
              >
                Aprobă
              </button>
            )}
            {isDraft && !edit && schedule.config.teamPlan && <button
              className="rounded-xl min-h-12 px-4 text-sm font-medium border border-line-strong bg-white text-brand-ink hover:bg-brand-50"
              onClick={() => { setRegenerating(true); window.scrollTo(0, 0); }}>Regenerează</button>}
            {isDraft && schedule.config.teamPlan && <button className="border rounded-xl min-h-12 px-4 text-sm bg-white" disabled={saving}
              onClick={() => edit ? setEdit(undefined) : setEdit(schedule.teamView)}>{edit ? 'Renunță' : 'Modifică echipele'}</button>}
            {edit && <button className="bg-brand text-white rounded-xl px-4 min-h-12" disabled={saving} onClick={save}>Salvează modificările</button>}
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
              disabled={!!edit || exportingImage}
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
              disabled={!!edit || exportingPdf}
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

      <TeamReview plan={schedule.config.teamPlan} view={edit ?? schedule.teamView} onChange={edit && !saving ? setEdit : undefined}/>
    </div>
  );
}
