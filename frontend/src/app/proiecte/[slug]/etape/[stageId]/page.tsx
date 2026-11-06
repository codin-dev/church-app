'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Heart } from 'lucide-react';
import PublicPageLayout from '@/components/public/PublicPageLayout';
import MonthlyChart from '@/components/projects/MonthlyChart';
import ProjectPageState from '@/components/projects/ProjectPageState';
import StageProgressView from '@/components/projects/StageProgressView';
import { STAGE_STATUS_BADGE, STAGE_STATUS_LABEL } from '@/components/projects/StageTimeline';
import { useProjectData } from '@/components/projects/useProjectData';
import { isMemberProject } from '@/lib/api/projects';
import { formatCount, formatLei, formatRoDate } from '@/lib/projectFormat';

/** Screen G: one stage of a project — progress, figures, monthly chart, the member's own total. */
export default function PublicStagePage() {
  const { slug, stageId } = useParams<{ slug: string; stageId: string }>();
  const { data, error, loading, loggedIn } = useProjectData(slug);

  if (!data) {
    return (
      <PublicPageLayout>
        <ProjectPageState loading={loading} error={error} loggedIn={loggedIn} />
      </PublicPageLayout>
    );
  }

  const stages = [...data.stages].sort((a, b) => a.position - b.position);
  const index = stages.findIndex(s => String(s.id) === stageId);
  const stage = index >= 0 ? stages[index] : null;
  const backLink = (
    <Link
      href={`/proiecte/${data.slug}`}
      className="inline-flex min-h-12 min-w-0 items-center gap-2 rounded-lg px-2 text-base font-semibold text-brand-ink hover:text-brand-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <span aria-hidden="true">←</span>
      <span className="truncate">{data.title}</span>
    </Link>
  );

  if (!stage) {
    return (
      <PublicPageLayout>
        <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-5 py-16 text-center">
          <p className="text-lg leading-7 text-ink-body">Etapa nu a fost găsită.</p>
          {backLink}
        </div>
      </PublicPageLayout>
    );
  }

  const mine = isMemberProject(data)
    ? data.myContributions.items.filter(i => i.stageId === stage.id).reduce((sum, i) => sum + i.amount, 0)
    : 0;
  const myTotal = Math.round(mine * 100) / 100;
  const target = stage.progress.mode === 'fixed' ? stage.progress.target : null;

  return (
    <PublicPageLayout>
      <div className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-3 py-1 sm:px-6">
          {backLink}
          <span className="shrink-0 pr-2 text-sm text-ink-muted">
            Etapa {index + 1} din {stages.length}
          </span>
        </div>
      </div>

      <main className="mx-auto flex max-w-3xl flex-col gap-4 px-5 pb-12 pt-6 sm:px-6">
        <header className="flex flex-col gap-2.5">
          <span className={`self-start rounded-full px-3 py-1 text-[13px] font-semibold leading-[18px] ${STAGE_STATUS_BADGE[stage.status]}`}>
            {STAGE_STATUS_LABEL[stage.status]}
          </span>
          <h1 className="font-display text-[34px] font-semibold leading-[38px] text-ink sm:text-[2.75rem] sm:leading-[1.1]">{stage.title}</h1>
          {stage.description && (
            <p className="whitespace-pre-line text-[17px] leading-[26px] text-ink-soft">{stage.description}</p>
          )}
        </header>

        <section aria-label="Progresul etapei" className="mt-2 flex flex-col gap-4 rounded-3xl border border-line bg-white p-5 sm:p-6">
          <StageProgressView stage={stage} size="card" tone="light" />
          <p className="text-sm leading-5 text-ink-muted">
            {formatCount(stage.contributionCount, 'contribuție', 'contribuții')}
            {stage.lastContributionOn && ` · ultima pe ${formatRoDate(stage.lastContributionOn)}`}
          </p>
        </section>

        {stage.monthlyHistory.length >= 2 && <MonthlyChart history={stage.monthlyHistory} target={target} />}

        {myTotal > 0 && (
          <section className="flex items-start gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-4 sm:px-5">
            <Heart className="mt-0.5 h-5 w-5 shrink-0 text-brand-ink" aria-hidden="true" />
            <div>
              <p className="text-base font-semibold leading-6 text-brand-ink">Contribuțiile tale: {formatLei(myTotal)}</p>
              <p className="mt-0.5 text-sm leading-5 text-slate-700">Doar tu vezi această sumă, când ești conectat.</p>
            </div>
          </section>
        )}

        {data.contributionInfo && (
          <Link
            href={`/proiecte/${data.slug}#cum-poti-contribui`}
            className="mt-2 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand text-base font-semibold text-white transition hover:bg-brand-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Cum poți contribui <span aria-hidden="true">→</span>
          </Link>
        )}
      </main>
    </PublicPageLayout>
  );
}
