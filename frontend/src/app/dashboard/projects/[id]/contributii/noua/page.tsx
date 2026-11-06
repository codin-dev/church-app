'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { projectsApi, type AdminProjectDto, type ContributionInput } from '@/lib/api/projects';
import AccessDenied from '@/components/projects/admin/AccessDenied';
import ContributionForm from '@/components/projects/admin/ContributionForm';
import { currentStageId, emptyContributionForm } from '@/components/projects/admin/contributionState';

export default function NewContributionPage() {
  const id = Number(useParams<{ id: string }>().id);
  const router = useRouter();
  const { hasPermission } = useAuth();
  const allowed = hasPermission('manage_contributions');
  const [project, setProject] = useState<AdminProjectDto | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (allowed) projectsApi.get(id).then(setProject).catch(e => setError(e instanceof Error ? e.message : 'Nu am putut încărca proiectul.'));
  }, [allowed, id]);

  if (!allowed) return <AccessDenied />;
  if (error) return <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p>;
  if (!project) return <p className="text-ink-soft">Se încarcă…</p>;
  const back = () => router.push(`/dashboard/projects/${id}`);

  return (
    <div className="space-y-6">
      <Link href={`/dashboard/projects/${id}`} className="inline-flex min-h-12 items-center gap-2 font-semibold text-brand-ink hover:underline">
        <span aria-hidden="true">←</span> {project.title}
      </Link>
      <div className="flex flex-wrap gap-8 rounded-3xl bg-white p-6 shadow-sm sm:p-9">
        <div className="flex flex-[1_1_260px] flex-col gap-3">
          <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">Adaugă contribuție</h1>
          <span aria-hidden="true" className="block h-0.5 w-12 bg-accent" />
          <p className="text-[17px] leading-relaxed text-ink-soft">Totalul etapei și graficul de pe proiector se actualizează imediat.</p>
          <p className="mt-2 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-4 text-[15px] text-brand-ink">
            Numele membrilor nu apar niciodată public. Biserica vede doar totalul și numărul de contribuții.
          </p>
        </div>
        <div className="flex min-w-0 flex-[999_1_520px]">
          <ContributionForm
            initial={emptyContributionForm(currentStageId(project.stages))}
            stages={project.stages}
            onCancel={back}
            onSave={async (payload) => { await projectsApi.createContribution(id, payload as ContributionInput); }}
            onSaved={back}
          />
        </div>
      </div>
    </div>
  );
}
