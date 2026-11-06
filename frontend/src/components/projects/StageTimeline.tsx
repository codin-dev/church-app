import Link from 'next/link';
import { Check } from 'lucide-react';
import type { PublicStageDto, StageStatus } from '@/lib/api/projects';
import { formatAmount, formatLei, formatRoDate } from '@/lib/projectFormat';

export const STAGE_STATUS_LABEL: Record<StageStatus, string> = {
  completed: 'Finalizată',
  active: 'În derulare',
  planned: 'Urmează',
};

export const STAGE_STATUS_BADGE: Record<StageStatus, string> = {
  completed: 'bg-emerald-50 text-emerald-700',
  active: 'bg-brand-50 text-brand-ink',
  planned: 'bg-slate-100 text-ink-soft',
};

function stageDetail(stage: PublicStageDto): string {
  const p = stage.progress;
  if (stage.status === 'completed') {
    return stage.completedAt ? `${formatLei(p.raised)} · finalizată pe ${formatRoDate(stage.completedAt)}` : formatLei(p.raised);
  }
  if (stage.status === 'planned' && p.raised === 0) {
    if (p.mode === 'fixed') return `Obiectiv: ${formatLei(p.target)}`;
    return p.mode === 'open' ? 'Strângem pas cu pas' : 'Fără o sumă anume';
  }
  if (p.mode === 'fixed') return `${formatAmount(p.raised)} din ${formatLei(p.target)} · ${p.pct}%`;
  return `S-au strâns ${formatLei(p.raised)}`;
}

function Dot({ status }: { status: StageStatus }) {
  if (status === 'completed') {
    return (
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600">
        <Check className="h-4 w-4 text-white" strokeWidth={3} aria-hidden="true" />
      </span>
    );
  }
  if (status === 'active') return <span className="h-7 w-7 rounded-full border-[6px] border-brand bg-white" />;
  return <span className="h-7 w-7 rounded-full border-2 border-line-strong bg-white" />;
}

type StageTimelineProps = {
  slug: string;
  stages: PublicStageDto[];
};

/** Screen F „Toate etapele”: vertical timeline with a status word on every stage. */
export default function StageTimeline({ slug, stages }: StageTimelineProps) {
  const ordered = [...stages].sort((a, b) => a.position - b.position);
  return (
    <section className="flex flex-col">
      <h2 id="toate-etapele" className="mb-3 text-[22px] font-bold leading-[30px] tracking-tight text-ink">
        Toate etapele
      </h2>
      <ol aria-labelledby="toate-etapele">
        {ordered.map((stage, i) => {
          const last = i === ordered.length - 1;
          return (
            <li key={stage.id} className="flex gap-3.5">
              <div className="flex w-7 shrink-0 flex-col items-center" aria-hidden="true">
                <Dot status={stage.status} />
                <span className={`min-h-5 w-0.5 grow ${last ? 'bg-transparent' : stage.status === 'completed' ? 'bg-emerald-600' : 'bg-line'}`} />
              </div>
              <div className="flex min-w-0 grow flex-col gap-1 pb-5 pt-0.5">
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/proiecte/${slug}/etape/${stage.id}`}
                    className={`min-w-0 text-[17px] leading-6 text-ink hover:text-brand-ink hover:underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${stage.status === 'active' ? 'font-bold' : 'font-semibold'}`}
                  >
                    {stage.title}
                  </Link>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${STAGE_STATUS_BADGE[stage.status]}`}>
                    {STAGE_STATUS_LABEL[stage.status]}
                  </span>
                </div>
                <span className="text-[15px] leading-[22px] text-ink-soft">{stageDetail(stage)}</span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
