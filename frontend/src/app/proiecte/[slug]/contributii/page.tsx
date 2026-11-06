'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import PublicPageLayout from '@/components/public/PublicPageLayout';
import ProjectPageState from '@/components/projects/ProjectPageState';
import PublicContributionList from '@/components/projects/PublicContributionList';
import { useProjectData } from '@/components/projects/useProjectData';
import { usePublicContributions } from '@/components/projects/usePublicContributions';
import { isMemberProject, type MemberProjectDto, type PublicProjectDto } from '@/lib/api/projects';
import { formatLei } from '@/lib/projectFormat';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

/** Read-only list of a project's contributions, without names — for the whole congregation. */
export default function PublicContributionsPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data, error, loading, loggedIn } = useProjectData(slug);

  return (
    <PublicPageLayout showHomeLink>
      {data ? <Contributions project={data} /> : <ProjectPageState loading={loading} error={error} loggedIn={loggedIn} />}
    </PublicPageLayout>
  );
}

function Contributions({ project }: { project: PublicProjectDto | MemberProjectDto }) {
  const [stageId, setStageId] = useState<number | undefined>(undefined);
  const list = usePublicContributions(project.slug, isMemberProject(project), stageId);
  const stages = [...project.stages].sort((a, b) => a.position - b.position);
  const stageTitles = new Map(stages.map(s => [s.id, s.title]));

  return (
    <main className="mx-auto max-w-3xl px-5 pb-12 pt-7 sm:px-8 sm:pt-10">
      <Link href={`/proiecte/${project.slug}`} className={`inline-flex min-h-12 items-center gap-2 rounded-lg px-2 text-[17px] font-semibold text-brand-ink hover:text-brand-deep ${focus}`}>
        <span aria-hidden="true">←</span> Înapoi la proiect
      </Link>

      <header className="mt-3 flex flex-col gap-2.5">
        <p className="text-[13px] font-semibold leading-5 tracking-[0.16em] text-brand-ink">{project.title.toUpperCase()}</p>
        <h1 className="font-display text-[34px] font-semibold leading-[38px] text-ink sm:text-5xl sm:leading-[1.05]">Contribuții</h1>
        <div className="h-[3px] w-14 rounded-full bg-accent" aria-hidden="true" />
        <p className="mt-1 text-[17px] leading-[26px] text-ink-soft">
          Aici vezi toate contribuțiile pentru acest proiect, de la cea mai nouă la cea mai veche.
          Din respect pentru cei care contribuie, nu afișăm numele lor.
        </p>
      </header>

      <div className="mt-6 flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-line bg-white px-5 py-4 shadow-sm">
        <div>
          <p className="text-base text-ink-soft">Strâns până acum</p>
          <p className="font-display text-3xl font-semibold text-ink">{formatLei(project.totalRaised)}</p>
        </div>
        {stages.length > 1 && (
          <div className="w-full sm:w-auto">
            <label htmlFor="stage-filter" className="block text-base font-semibold text-ink">Arată contribuțiile pentru</label>
            <select
              id="stage-filter"
              value={stageId ?? ''}
              onChange={e => setStageId(e.target.value ? Number(e.target.value) : undefined)}
              className={`mt-1 min-h-12 w-full rounded-xl border border-line bg-white px-4 text-[17px] text-ink sm:w-72 ${focus}`}
            >
              <option value="">Toate etapele</option>
              {stages.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
          </div>
        )}
      </div>

      <section aria-labelledby="list-title" className="mt-6">
        <h2 id="list-title" className="sr-only">Lista contribuțiilor</h2>
        {list.items.length > 0 && <PublicContributionList items={list.items} stageTitles={stageTitles} />}
        {!list.loading && !list.failed && list.items.length === 0 && (
          <p className="rounded-2xl border border-line bg-white px-5 py-8 text-center text-[17px] text-ink-soft">
            Încă nu există contribuții aici.
          </p>
        )}
        {list.failed && (
          <p role="alert" className="mt-4 rounded-2xl bg-red-50 px-5 py-4 text-[17px] text-red-800">
            Nu am putut încărca lista. Verifică internetul și încearcă din nou.
          </p>
        )}
        {list.loading && <p className="mt-4 px-1 text-[17px] text-ink-soft">Se încarcă…</p>}
        {(list.hasMore || list.failed) && !list.loading && (
          <button type="button" onClick={list.loadMore}
            className={`mt-5 min-h-14 w-full rounded-xl border border-line bg-white text-[17px] font-semibold text-brand-ink hover:bg-ground ${focus}`}>
            {list.failed ? 'Încearcă din nou' : 'Arată mai multe'}
          </button>
        )}
      </section>
    </main>
  );
}
