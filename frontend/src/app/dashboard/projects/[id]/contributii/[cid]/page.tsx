'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { projectsApi, type AdminContributionDto, type AdminProjectDto } from '@/lib/api/projects';
import { formatLei, formatRoDate } from '@/lib/projectFormat';
import AccessDenied from '@/components/projects/admin/AccessDenied';
import ContributionForm from '@/components/projects/admin/ContributionForm';
import { formFromContribution, toContributionInput } from '@/components/projects/admin/contributionState';

export default function EditContributionPage() {
  const params = useParams<{ id: string; cid: string }>();
  const id = Number(params.id);
  const cid = Number(params.cid);
  const router = useRouter();
  const { hasPermission } = useAuth();
  const allowed = hasPermission('manage_contributions');
  const [project, setProject] = useState<AdminProjectDto | null>(null);
  const [contribution, setContribution] = useState<AdminContributionDto | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!allowed) return;
    Promise.all([projectsApi.get(id), projectsApi.getContribution(id, cid)])
      .then(([p, c]) => { setProject(p); setContribution(c); })
      .catch(e => setError(e instanceof Error ? e.message : 'Nu am putut încărca contribuția.'));
  }, [allowed, id, cid]);

  if (!allowed) return <AccessDenied />;
  if (error) return <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p>;
  if (!project || !contribution) return <p className="text-ink-soft">Se încarcă…</p>;

  const back = () => router.push(`/dashboard/projects/${id}/contributii`);
  const initial = formFromContribution(contribution);

  return (
    <div className="space-y-6">
      <Link href={`/dashboard/projects/${id}/contributii`} className="inline-flex min-h-12 items-center gap-2 font-semibold text-brand-ink hover:underline">
        <span aria-hidden="true">←</span> Contribuții
      </Link>
      <div className="flex flex-wrap gap-8 rounded-3xl bg-white p-6 shadow-sm sm:p-9">
        <div className="flex flex-[1_1_260px] flex-col gap-3">
          <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">Editează contribuția</h1>
          <span aria-hidden="true" className="block h-0.5 w-12 bg-accent" />
          <p className="text-[17px] leading-relaxed text-ink-soft">{formatLei(contribution.amount)} · {formatRoDate(contribution.contributedOn)}</p>
        </div>
        <div className="flex min-w-0 flex-[999_1_520px]">
          <ContributionForm
            initial={initial}
            stages={project.stages}
            existing={toContributionInput(initial)}
            onCancel={back}
            onSave={async (payload) => { await projectsApi.updateContribution(id, cid, payload); }}
            onSaved={back}
            onDelete={async () => { await projectsApi.removeContribution(id, cid); back(); }}
          />
        </div>
      </div>
    </div>
  );
}
