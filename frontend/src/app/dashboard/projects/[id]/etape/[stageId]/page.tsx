'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { projectsApi, type AdminProjectDto, type StageInput } from '@/lib/api/projects';
import AccessDenied from '@/components/projects/admin/AccessDenied';
import StageEditorForm from '@/components/projects/admin/StageEditorForm';
import { emptyForm, formFromStage, toInput } from '@/components/projects/admin/stageForm';

export default function StageEditorPage() {
  const params = useParams<{ id: string; stageId: string }>();
  const id = Number(params.id);
  const isNew = params.stageId === 'noua';
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_projects');
  const [project, setProject] = useState<AdminProjectDto | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!canManage) return;
    projectsApi.get(id).then(setProject).catch(e => setError(e instanceof Error ? e.message : 'Nu am putut încărca proiectul.'));
  }, [canManage, id]);

  if (!canManage) return <AccessDenied />;
  if (error) return <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p>;
  if (!project) return <p className="text-ink-soft">Se încarcă…</p>;

  const stage = isNew ? undefined : project.stages.find(s => s.id === Number(params.stageId));
  if (!isNew && !stage) return <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-red-800">Etapa nu a fost găsită.</p>;

  const back = () => router.push(`/dashboard/projects/${id}`);
  const initial = stage ? formFromStage(stage) : emptyForm();
  const existing = stage && { input: toInput(initial, stage.completedAt), completedAt: stage.completedAt, raised: stage.raised };

  return (
    <div className="space-y-6">
      <nav aria-label="Navigare" className="text-sm text-ink-soft">
        <Link href="/dashboard/projects" className="hover:underline">Proiecte</Link> /{' '}
        <Link href={`/dashboard/projects/${id}`} className="hover:underline">{project.title}</Link> / {stage ? stage.title : 'Etapă nouă'}
      </nav>
      <div>
        <p className="text-xs font-semibold tracking-widest text-ink-soft">{stage ? `ETAPA ${stage.position}` : 'ETAPĂ NOUĂ'}</p>
        <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">{stage ? stage.title : 'Etapă nouă'}</h1>
        <span aria-hidden="true" className="mt-2 block h-0.5 w-12 bg-accent" />
      </div>
      <StageEditorForm
        initial={initial}
        existing={existing}
        onCancel={back}
        onSave={async payload => {
          if (stage) await projectsApi.updateStage(id, stage.id, payload as Partial<StageInput>);
          else await projectsApi.createStage(id, payload as StageInput);
          back();
        }}
        onDelete={stage ? async () => {
          await projectsApi.removeStage(id, stage.id);
          back();
        } : undefined}
      />
    </div>
  );
}
