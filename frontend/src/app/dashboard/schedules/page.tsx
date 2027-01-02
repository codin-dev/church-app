'use client';

import ScheduleCoordinator from '@/components/schedules/ScheduleCoordinator';

import ListStatus from '@/components/ui/ListStatus';
import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { schedulesApi, Schedule } from '@/lib/api/schedules';
import { CalendarDays } from 'lucide-react';

export default function SchedulesPage() {
  const router = useRouter();
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSchedules();
  }, []);

  const loadSchedules = async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const response = await schedulesApi.list();
      if (response.success && response.data) {
        setSchedules(response.data);
      } else {
        setLoadFailed(true);
      }
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!await confirmAction('Ștergi programarea?', 'După ștergere, nu o mai poți recupera.', 'Șterge programarea', true)) return;
    try {
      const response = await schedulesApi.delete(id);
      if (response.success) {
        loadSchedules();
      } else {
        notify.error('Nu am putut șterge programarea.');
      }
    } catch {
      notify.error('Nu am putut șterge programarea.');
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('ro-RO', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  };

  const getStatusBadge = (status: Schedule['status']) => {
    switch (status) {
      case 'draft':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-800">
            Ciornă
          </span>
        );
      case 'published':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
            Publicat
          </span>
        );
      case 'archived':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500 italic">
            Arhivat
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div>
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-ink tracking-tight">Programări</h1>
          <p className="text-slate-600 mt-1">Gestionarea programărilor pentru servicii</p>
        </div>
        <button
          onClick={() => router.push('/dashboard/schedules/new')}
          className="self-start sm:self-auto bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep transition text-sm font-medium min-h-12"
        >
          + Programare nouă
        </button>
      </div>

      <ScheduleCoordinator kind="preaching"/>
      {loading || loadFailed ? (
        <ListStatus loading={loading} message="Nu am putut încărca programările." retry={loadSchedules} />
      ) : schedules.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm p-12 text-center border border-line">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-ink"><CalendarDays className="h-7 w-7" aria-hidden="true" /></div>
          <h3 className="text-xl font-semibold text-slate-900 mb-2">Nicio programare</h3>
          <p className="text-slate-600">Alege „Programare nouă” pentru a crea prima programare.</p>
        </div>
      ) : (
        <>
          {/* Mobile card list */}
          <div className="sm:hidden space-y-3">
            {schedules.map((schedule) => (
              <div key={schedule.id} className="bg-white rounded-2xl shadow-sm p-4 border border-line">
                <div className="flex items-start justify-between gap-2 mb-1">
                  <span className="text-sm font-semibold text-slate-900">{schedule.title}</span>
                  {getStatusBadge(schedule.status)}
                </div>
                <p className="text-xs text-slate-500 mb-0.5">
                  {formatDate(schedule.start_date)} — {formatDate(schedule.end_date)}
                </p>
                {schedule.created_by_name && (
                  <p className="text-xs text-slate-400 mb-3">{schedule.created_by_name}</p>
                )}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => router.push(`/dashboard/schedules/${schedule.id}`)}
                    className="flex-1 min-h-12 text-center text-sm font-medium text-brand-ink border border-brand-200 rounded-md py-1.5 hover:bg-brand-50 transition"
                  >
                    Deschide
                  </button>
                  <button
                    onClick={() => router.push(`/dashboard/schedules/new?from=${schedule.id}`)}
                    title="Creează o copie a programării pentru alte date"
                    className="flex-1 min-h-12 text-center text-sm font-medium text-slate-600 border border-slate-200 rounded-md py-1.5 hover:bg-slate-50 transition"
                  >
                    Duplică
                  </button>
                  <button
                    onClick={() => handleDelete(schedule.id)}
                    className="flex-1 min-h-12 text-center text-sm font-medium text-red-600 border border-red-200 rounded-md py-1.5 hover:bg-red-50 transition"
                  >
                    Șterge
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden sm:block bg-white rounded-2xl shadow-sm overflow-x-auto border border-line">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Titlu</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Perioadă</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Status</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Creat de</th>
                  <th className="px-6 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Acțiuni</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-slate-200">
                {schedules.map((schedule) => (
                  <tr key={schedule.id} className="hover:bg-slate-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="text-sm font-semibold text-slate-900">{schedule.title}</span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-900">
                      {formatDate(schedule.start_date)} — {formatDate(schedule.end_date)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {getStatusBadge(schedule.status)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">
                      {schedule.created_by_name}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => router.push(`/dashboard/schedules/${schedule.id}`)}
                          title="Deschide"
                          className="p-1.5 rounded text-brand-ink hover:bg-brand-50 transition"
                        >
                          <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                        </button>
                        <button
                          onClick={() => router.push(`/dashboard/schedules/new?from=${schedule.id}`)}
                          title="Creează o copie a programării pentru alte date"
                          className="p-1.5 rounded text-slate-500 hover:bg-slate-100 transition"
                        >
                          <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                        </button>
                        <button
                          onClick={() => handleDelete(schedule.id)}
                          title="Șterge"
                          className="p-1.5 rounded text-red-600 hover:bg-red-50 transition"
                        >
                          <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
