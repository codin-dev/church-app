'use client';

import Link from 'next/link';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type { AdminStageDto, StageStatus } from '@/lib/api/projects';
import { formatLei } from '@/lib/projectFormat';

const STATUS_LABEL: Record<StageStatus, string> = {
  completed: 'Finalizată',
  active: 'În derulare',
  planned: 'Urmează',
};

function targetText(stage: AdminStageDto): string {
  if (stage.progress.mode === 'fixed') return `${formatLei(stage.progress.target)} (${stage.progress.pct}%)`;
  return stage.targetMode === 'open' ? 'Pas cu pas' : 'Fără sumă anume';
}

type Props = {
  projectId: number;
  stages: AdminStageDto[];
  canManage: boolean;
  busyStageId: number | null;
  onTogglePublic: (stage: AdminStageDto) => void;
  onMove: (index: number, direction: -1 | 1) => void;
};

export default function StagesTable({ projectId, stages, canManage, busyStageId, onTogglePublic, onMove }: Props) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-white shadow-sm">
      <table className="record-table w-full min-w-[40rem] text-left text-sm">
        <caption className="sr-only">Etapele proiectului</caption>
        <thead className="border-b border-line bg-ground text-xs uppercase tracking-wide text-ink-soft">
          <tr>
            <th scope="col" className="px-4 py-3">Etapa</th>
            <th scope="col" className="px-4 py-3">Stare</th>
            <th scope="col" className="px-4 py-3">Obiectiv</th>
            <th scope="col" className="px-4 py-3">Strâns</th>
            <th scope="col" className="px-4 py-3">Pe pagina publică</th>
            {canManage && <th scope="col" className="px-4 py-3"><span className="sr-only">Ordine</span></th>}
          </tr>
        </thead>
        <tbody>
          {stages.map((stage, index) => (
            <tr key={stage.id} className="border-b border-line last:border-0">
              <td className="px-4 py-3">
                <Link
                  href={`/dashboard/projects/${projectId}/etape/${stage.id}`}
                  className="font-semibold text-brand-ink hover:underline"
                >
                  {stage.title}
                </Link>
              </td>
              <td data-field="Stare" className="px-4 py-3 text-ink">{STATUS_LABEL[stage.status]}</td>
              <td data-field="Obiectiv" className="px-4 py-3 text-ink">{targetText(stage)}</td>
              <td data-field="Strâns" className="px-4 py-3 text-ink">{formatLei(stage.raised)}</td>
              <td data-field="Pe pagina publică" className="px-4 py-3">
                <button
                  type="button"
                  role="switch"
                  aria-checked={stage.isPublic}
                  aria-label={`Pe pagina publică: ${stage.title}`}
                  disabled={!canManage || busyStageId === stage.id}
                  onClick={() => onTogglePublic(stage)}
                  className="group inline-flex min-h-12 min-w-12 items-center justify-center disabled:opacity-60"
                >
                  <span
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${
                      stage.isPublic ? 'switch-on' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full switch-thumb shadow transition-transform ${
                        stage.isPublic ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </span>
                </button>
                <span className="ml-2 align-middle text-xs text-ink-soft">{stage.isPublic ? 'Da' : 'Nu'}</span>
              </td>
              {canManage && (
                <td data-field="Ordine" className="px-4 py-3">
                  <div className="flex gap-1">
                    <button
                      type="button"
                      aria-label="Mută etapa mai sus"
                      disabled={index === 0}
                      onClick={() => onMove(index, -1)}
                      className="flex h-12 w-12 items-center justify-center rounded-lg border border-line text-ink hover:bg-ground disabled:opacity-40"
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Mută etapa mai jos"
                      disabled={index === stages.length - 1}
                      onClick={() => onMove(index, 1)}
                      className="flex h-12 w-12 items-center justify-center rounded-lg border border-line text-ink hover:bg-ground disabled:opacity-40"
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
