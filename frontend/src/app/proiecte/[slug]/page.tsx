'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ListChecks } from 'lucide-react';
import PublicPageLayout from '@/components/public/PublicPageLayout';
import ContributionInfoCard from '@/components/projects/ContributionInfoCard';
import CurrentStageCard from '@/components/projects/CurrentStageCard';
import ProjectPageState from '@/components/projects/ProjectPageState';
import StageTimeline from '@/components/projects/StageTimeline';
import { useProjectData } from '@/components/projects/useProjectData';
import { formatRoDate } from '@/lib/projectFormat';

/** Screen F: the public page of a church project. */
export default function PublicProjectPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data, error, loading, loggedIn } = useProjectData(slug);

  if (!data) {
    return (
      <PublicPageLayout showHomeLink>
        <ProjectPageState loading={loading} error={error} loggedIn={loggedIn} />
      </PublicPageLayout>
    );
  }

  const stages = [...data.stages].sort((a, b) => a.position - b.position);
  const currentIndex = stages.findIndex(s => s.id === data.currentStageId);
  const current = currentIndex >= 0 ? stages[currentIndex] : null;

  return (
    <PublicPageLayout showHomeLink>
      <main className="mx-auto max-w-6xl px-5 pb-12 pt-7 sm:px-8 sm:pt-10">
        <header className="flex max-w-2xl flex-col gap-2.5">
          <p className="text-[13px] font-semibold leading-5 tracking-[0.16em] text-brand-ink">CONSTRUIM ÎMPREUNĂ</p>
          <h1 className="font-display text-[34px] font-semibold leading-[38px] text-ink sm:text-5xl sm:leading-[1.05]">{data.title}</h1>
          <div className="h-[3px] w-14 rounded-full bg-accent" aria-hidden="true" />
          {data.description && (
            <p className="mt-1 whitespace-pre-line text-[17px] leading-[26px] text-ink-soft">{data.description}</p>
          )}
        </header>

        <div className="mt-6 grid gap-8 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-12">
          <div className="flex flex-col gap-8">
            {current && (
              <CurrentStageCard slug={data.slug} stage={current} stageNumber={currentIndex + 1} stageCount={stages.length} />
            )}
            {stages.length > 0 && <StageTimeline slug={data.slug} stages={stages} />}
          </div>
          <div className="flex flex-col gap-4">
            {data.contributionInfo && <ContributionInfoCard info={data.contributionInfo} />}
            <Link
              href={`/proiecte/${data.slug}/contributii`}
              className="flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-white px-5 py-4 shadow-sm hover:bg-ground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <ListChecks className="h-6 w-6 shrink-0 text-brand-ink" aria-hidden="true" />
              <span className="flex-1">
                <span className="block text-[17px] font-semibold text-ink">Vezi toate contribuțiile</span>
                <span className="block text-base text-ink-soft">Data, suma și felul fiecărei contribuții, fără nume</span>
              </span>
              <span aria-hidden="true" className="text-xl text-brand-ink">→</span>
            </Link>
            <p className="px-1 text-sm leading-5 text-ink-muted">
              Actualizat la {formatRoDate(data.updatedAt)} · Mulțumim pentru fiecare contribuție.
            </p>
          </div>
        </div>
      </main>
    </PublicPageLayout>
  );
}
