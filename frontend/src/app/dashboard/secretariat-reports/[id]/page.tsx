'use client';

import { notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { secretariatReportApi, SecretariatReport, SecretariatReportData } from '@/lib/secretariatReportApi';

export default function SecretariatReportDetailPage() {
  const params = useParams();
  const router = useRouter();
  const [report, setReport] = useState<SecretariatReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadReport();
  }, []);

  const loadReport = async () => {
    try {
      const id = parseInt(params.id as string);
      const response = await secretariatReportApi.getById(id);
      if (response.success && response.data) {
        setReport(response.data);
      }
    } catch (error) {
      console.error('Failed to load report:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async () => {
    if (!report) return;
    const token = localStorage.getItem('accessToken');
    const url = secretariatReportApi.getDownloadUrl(report.id);
    try {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Download failed');
      const blob = await response.blob();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `secretariat-report-${report.year}.pptx`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (error) {
      console.error('Failed to download:', error);
      notify.error('Eroare la descărcarea fișierului');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
      </div>
    );
  }

  if (!report) {
    return <div className="text-center py-12 text-slate-500">Raportul nu a fost găsit.</div>;
  }

  const data = report.report_data;
  const REASON_LABELS: Record<string, string> = {
    transfer: 'Transfer',
    excluded: 'Excludere',
    deceased: 'Decedat',
    manual: 'Manual',
  };

  return (
    <div>
      {/* Header */}
      <div className="mb-8 flex items-center justify-between">
        <div>
          <button
            onClick={() => router.push('/dashboard/secretariat-reports')}
            className="text-brand-ink hover:text-brand-deep text-sm mb-2 inline-block"
          >
            ← Înapoi la lista rapoarte
          </button>
          <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">
            Dare de Seamă Secretariat {data.year}
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Generat la {new Date(report.generated_at).toLocaleDateString('ro-RO', {
              day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
            })}
          </p>
        </div>
        {report.pptx_file_path && (
          <button
            onClick={handleDownload}
            className="bg-brand text-white px-6 py-3 rounded-xl hover:bg-brand-deep transition text-lg font-semibold"
          >
            Descarcă PPTX
          </button>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="bg-brand-50 rounded-lg p-6 text-center">
          <div className="text-4xl font-bold text-brand-ink">{data.summary.totalMembers}</div>
          <div className="text-slate-600 mt-1">Membri Înscriși</div>
        </div>
        <div className="bg-green-50 rounded-lg p-6 text-center">
          <div className="text-4xl font-bold text-green-700">{data.summary.totalDependents}</div>
          <div className="text-slate-600 mt-1">Aparținători</div>
        </div>
        <div className="bg-yellow-50 rounded-lg p-6 text-center">
          <div className="text-4xl font-bold text-yellow-700">{data.summary.totalFamilies}</div>
          <div className="text-slate-600 mt-1">Familii</div>
        </div>
      </div>

      {/* Age Distribution - Members */}
      {data.memberAgeDistribution.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm p-6 mb-6 border border-line">
          <h2 className="text-xl font-bold text-slate-900 mb-4">Distribuție pe vârste — Membri</h2>
          <BarChart data={data.memberAgeDistribution} color="#2563EB" />
        </div>
      )}

      {/* Age Distribution - Dependents */}
      {data.dependentAgeDistribution.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm p-6 mb-6 border border-line">
          <h2 className="text-xl font-bold text-slate-900 mb-4">Distribuție pe vârste — Aparținători</h2>
          <BarChart data={data.dependentAgeDistribution} color="#16A34A" />
        </div>
      )}

      {/* Gender Distribution */}
      <div className="bg-white rounded-2xl shadow-sm p-6 mb-6 border border-line">
        <h2 className="text-xl font-bold text-slate-900 mb-4">Distribuție pe gen</h2>
        <div className="grid grid-cols-2 gap-4 max-w-md">
          <div className="bg-brand-50 rounded-lg p-4 text-center">
            <div className="text-3xl font-bold text-brand-ink">{data.genderDistribution.M}</div>
            <div className="text-slate-600">Bărbați</div>
          </div>
          <div className="bg-pink-50 rounded-lg p-4 text-center">
            <div className="text-3xl font-bold text-pink-700">{data.genderDistribution.F}</div>
            <div className="text-slate-600">Femei</div>
          </div>
        </div>
      </div>

      {/* New Members */}
      {data.newMembers.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm p-6 mb-6 border border-line">
          <h2 className="text-xl font-bold text-slate-900 mb-4">
            Membri Noi în {data.year} ({data.newMembers.length})
          </h2>
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">#</th>
                <th className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Nume</th>
                <th className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Data</th>
                <th className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Metoda</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {data.newMembers.map((m, i) => (
                <tr key={i}>
                  <td className="px-4 py-2 text-sm">{i + 1}</td>
                  <td className="px-4 py-2 text-sm font-medium">{m.name}</td>
                  <td className="px-4 py-2 text-sm">{m.date}</td>
                  <td className="px-4 py-2 text-sm">{m.method === 'B' ? 'Botez' : 'Transfer'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Members Left (dashboard only, not in PPTX) */}
      {data.membersLeft && data.membersLeft.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm p-6 mb-6 border border-line">
          <h2 className="text-xl font-bold text-slate-900 mb-4">
            Membri Plecați în {data.year} ({data.membersLeft.length})
          </h2>
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">#</th>
                <th className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Nume</th>
                <th className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Data</th>
                <th className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Motiv</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {data.membersLeft.map((m, i) => (
                <tr key={i}>
                  <td className="px-4 py-2 text-sm">{i + 1}</td>
                  <td className="px-4 py-2 text-sm font-medium">{m.name}</td>
                  <td className="px-4 py-2 text-sm">{m.date}</td>
                  <td className="px-4 py-2 text-sm">{REASON_LABELS[m.reason] || m.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Events Sections */}
      <EventSection title="Botezuri" data={data.events.baptisms} year={data.year}
        columns={['Data', 'Nume', 'Nr.', 'Slujitori']}
        renderRow={(b) => [b.date, b.names, String(b.count), b.ministers]} />

      <EventSection title="Binecuvântări de Copii" data={data.events.blessings} year={data.year}
        columns={['Data', 'Copil', 'Părinți']}
        renderRow={(b) => [b.date, b.childName, b.parents]} />

      <EventSection title="Nunți" data={data.events.weddings} year={data.year}
        columns={['Data', 'Mire', 'Mireasă', 'Slujitori']}
        renderRow={(w) => [w.date, w.groom, w.bride, w.ministers]} />

      <EventSection title="Ordinări" data={data.events.ordinations} year={data.year}
        columns={['Data', 'Persoana', 'Funcția']}
        renderRow={(o) => [o.date, o.person, o.role]} />

      <EventSection title="Înmormântări" data={data.events.funerals} year={data.year}
        columns={['Data', 'Decedat', 'Slujitori']}
        renderRow={(f) => [f.date, f.deceased, f.ministers]} />
    </div>
  );
}

function BarChart({ data, color }: { data: { range: string; count: number }[]; color: string }) {
  const maxCount = Math.max(...data.map(d => d.count), 1);
  return (
    <div className="space-y-2">
      {data.map((d, i) => (
        <div key={i} className="flex items-center gap-3">
          <span className="text-sm text-slate-600 w-16 text-right">{d.range}</span>
          <div className="flex-1 bg-slate-100 rounded-full h-6 relative">
            <div
              className="h-6 rounded-full transition-all"
              style={{ width: `${(d.count / maxCount) * 100}%`, backgroundColor: color }}
            />
          </div>
          <span className="text-sm font-semibold w-8">{d.count}</span>
        </div>
      ))}
    </div>
  );
}

function EventSection({ title, data, year, columns, renderRow }: {
  title: string;
  data: any[];
  year: number;
  columns: string[];
  renderRow: (item: any) => string[];
}) {
  if (!data || data.length === 0) return null;

  return (
    <div className="bg-white rounded-2xl shadow-sm p-6 mb-6 border border-line">
      <h2 className="text-xl font-bold text-slate-900 mb-4">
        {title} {year} ({data.length})
      </h2>
      <table className="min-w-full divide-y divide-slate-200">
        <thead className="bg-slate-50">
          <tr>
            {columns.map((col, i) => (
              <th key={i} className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {data.map((item, i) => (
            <tr key={i}>
              {renderRow(item).map((cell, j) => (
                <td key={j} className="px-4 py-2 text-sm">{cell || '-'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
