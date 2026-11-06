'use client';

import { useState } from 'react';
import { singingGroupsApi, GenerationResult, GeneratedSlot, SingingGroupScheduleConfig } from '@/lib/api/singingGroups';
import { formatServiceLabel } from '@/lib/serviceLabel';

interface StepPreviewProps {
  scheduleId: number | null;
  title: string;
  startDate: string;
  endDate: string;
  config: SingingGroupScheduleConfig;
  onScheduleCreated: (id: number) => void;
}

export default function StepPreview({ scheduleId, title, startDate, endDate, config, onScheduleCreated }: StepPreviewProps) {
  const [result, setResult] = useState<GenerationResult | null>(null);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      // Create schedule if not yet created
      let id = scheduleId;
      if (!id) {
        const createResponse = await singingGroupsApi.createSchedule({
          title: title || 'Programare Cantari',
          start_date: startDate,
          end_date: endDate,
          config,
        });
        if (createResponse.success && createResponse.data) {
          id = createResponse.data.id;
          onScheduleCreated(id);
        } else {
          setError('Nu s-a putut crea programarea.');
          return;
        }
      }

      // Generate slots
      const genResponse = await singingGroupsApi.generateSlots(id);
      if (genResponse.success && genResponse.data) {
        setResult(genResponse.data);
      } else {
        setError('Eroare la generarea sloturilor.');
      }
    } catch (err) {
      console.error('Generation error:', err);
      setError('Eroare la generare.');
    } finally {
      setGenerating(false);
    }
  };

  const formatDate = (dateStr: string) => {
    const raw = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
    return new Date(raw + 'T12:00:00').toLocaleDateString('ro-RO', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  };

  // Group slots by date
  const slotsByDate = result?.slots.reduce((acc, slot) => {
    if (!acc[slot.slotDate]) acc[slot.slotDate] = [];
    acc[slot.slotDate].push(slot);
    return acc;
  }, {} as Record<string, GeneratedSlot[]>) || {};

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold text-slate-900">Previzualizare</h2>

      {!result && (
        <div className="text-center py-8">
          <button
            onClick={handleGenerate}
            disabled={generating}
            className="px-6 py-3 bg-brand text-white rounded-xl hover:bg-brand-deep disabled:opacity-50 font-medium"
          >
            {generating ? 'Se generează...' : 'Generează programarea'}
          </button>
          {error && <p className="text-red-600 text-sm mt-3">{error}</p>}
        </div>
      )}

      {result && (
        <>
          {/* Warnings */}
          {result.warnings.length > 0 && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <h3 className="text-sm font-semibold text-yellow-800 mb-2">Avertismente</h3>
              <ul className="text-sm text-yellow-700 space-y-1">
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Schedule table */}
          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Data</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Serviciu</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Trupa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {Object.entries(slotsByDate).sort(([a], [b]) => a.localeCompare(b)).map(([date, slots]) =>
                  slots.map((slot, idx) => (
                    <tr key={`${date}-${slot.serviceLabel}`} className={idx === 0 ? 'border-t-2 border-slate-300' : ''}>
                      {idx === 0 && (
                        <td className="px-4 py-2 text-sm font-medium text-slate-900 whitespace-nowrap" rowSpan={slots.length}>
                          {formatDate(date)}
                        </td>
                      )}
                      <td className="px-4 py-2 text-sm text-slate-600">{formatServiceLabel(slot.serviceLabel)}</td>
                      <td className="px-4 py-2 text-sm font-medium text-slate-900">Trupa #{slot.groupId}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Overrides */}
          {result.overrides.length > 0 && (
            <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
              <h3 className="text-sm font-semibold text-orange-800 mb-2">Inlocuiri ({result.overrides.length})</h3>
              <ul className="text-sm text-orange-700 space-y-1">
                {result.overrides.map((o, i) => (
                  <li key={i}>
                    {formatDate(o.slotDate)} {o.serviceLabel}: {o.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3">
            <button
              onClick={handleGenerate}
              disabled={generating}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-50 min-h-12"
            >
              Regenerează
            </button>
          </div>
        </>
      )}
    </div>
  );
}
