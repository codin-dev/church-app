'use client';

import ListStatus from '@/components/ui/ListStatus';
import { Dialog } from '@/components/feedback/Dialog';
import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { secretariatReportApi, SecretariatReportListItem } from '@/lib/secretariatReportApi';
import { ClipboardList } from 'lucide-react';

export default function SecretariatReportsPage() {
  const router = useRouter();
  const [reports, setReports] = useState<SecretariatReportListItem[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());

  useEffect(() => {
    loadReports();
  }, []);

  const loadReports = async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const response = await secretariatReportApi.list();
      if (response.success && response.data) {
        setReports(response.data);
      } else {
        setLoadFailed(true);
      }
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const response = await secretariatReportApi.generate(selectedYear);
      if (response.success) {
        setShowGenerateModal(false);
        loadReports();
      }
    } catch (error) {
      console.error('Failed to generate report:', error);
      notify.error('Eroare la generarea raportului');
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!await confirmAction('Ștergi raportul?', 'Raportul nu va mai apărea în listă.', 'Șterge raportul', true)) return;
    try {
      const response = await secretariatReportApi.delete(id);
      if (response.success) {
        loadReports();
      } else {
        notify.error('Nu am putut șterge raportul.');
      }
    } catch {
      notify.error('Nu am putut șterge raportul.');
    }
  };

  const handleDownload = async (id: number) => {
    const token = localStorage.getItem('accessToken');
    const url = secretariatReportApi.getDownloadUrl(id);
    try {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Download failed');
      const blob = await response.blob();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `secretariat-report-${id}.pptx`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (error) {
      console.error('Failed to download:', error);
      notify.error('Eroare la descărcarea fișierului');
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('ro-RO', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const yearOptions = [];
  const currentYear = new Date().getFullYear();
  for (let y = currentYear; y >= 2020; y--) {
    yearOptions.push(y);
  }

  return (
    <div>
      <div className="mb-8 flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">Dare de Seamă Secretariat</h1>
          <p className="text-slate-600 mt-2">Rapoarte anuale secretariat</p>
        </div>
        <button
          onClick={() => setShowGenerateModal(true)}
          className="bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep transition min-h-12"
        >
          + Generează raport
        </button>
      </div>

      {loading || loadFailed ? (
        <ListStatus loading={loading} message="Nu am putut încărca rapoartele." retry={loadReports} />
      ) : reports.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm p-12 text-center border border-line">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-ink"><ClipboardList className="h-7 w-7" aria-hidden="true" /></div>
          <h3 className="text-xl font-semibold text-slate-900 mb-2">Niciun raport generat</h3>
          <p className="text-slate-600">Alege „Generează raport” pentru a crea primul raport.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm overflow-x-auto border border-line">
          <table className="record-table min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">An</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Data generării</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Generat de</th>
                <th className="px-6 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Acțiuni</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-slate-200">
              {reports.map((report) => (
                <tr key={report.id} className="hover:bg-slate-50">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className="text-lg font-semibold text-slate-900">{report.year}</span>
                  </td>
                  <td data-field="Data generării" className="px-6 py-4 whitespace-nowrap text-sm text-slate-900">
                    {formatDate(report.generated_at)}
                  </td>
                  <td data-field="Generat de" className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">
                    {report.generated_by_name}
                  </td>
                  <td className="actions px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                    <button
                      onClick={() => router.push(`/dashboard/secretariat-reports/${report.id}`)}
                      className="text-brand-ink hover:text-brand-deep mr-4"
                    >
                      Vezi
                    </button>
                    {report.pptx_file_path && (
                      <button
                        onClick={() => handleDownload(report.id)}
                        className="text-green-600 hover:text-green-900 mr-4"
                      >
                        Descarcă PPTX
                      </button>
                    )}
                    <button
                      onClick={() => handleDelete(report.id)}
                      className="text-red-600 hover:text-red-900"
                    >
                      Șterge
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Generate Modal */}
      {showGenerateModal && (
        <Dialog onDismiss={() => setShowGenerateModal(false)}>
          <div className="bg-white rounded-lg p-6 w-96">
            <h2 className="text-xl font-bold text-slate-900 mb-4">Generează raport Secretariat</h2>
            <div className="mb-4">
              <label htmlFor="reports-selectedYear" className="block text-sm font-semibold text-slate-800 mb-1">An</label>
              <select id="reports-selectedYear"
                value={selectedYear}
                onChange={(e) => setSelectedYear(parseInt(e.target.value))}
                className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            <div data-actions className="flex justify-end gap-3">
              <button
                data-dismiss
                className="px-4 py-2 text-slate-800 bg-surface border border-line-strong rounded-xl hover:bg-slate-50 min-h-12"
                disabled={generating}
              >
                Anulează
              </button>
              <button
                onClick={handleGenerate}
                disabled={generating}
                className="px-4 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep disabled:opacity-50 min-h-12"
              >
                {generating ? 'Se generează...' : 'Generează'}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
