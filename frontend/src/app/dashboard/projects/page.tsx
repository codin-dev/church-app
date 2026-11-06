'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Archive, Plus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { projectsApi, type AdminProjectListItem } from '@/lib/api/projects';
import { formatLei } from '@/lib/projectFormat';
import AccessDenied from '@/components/projects/admin/AccessDenied';
import { VisibilityBadge } from '@/components/projects/admin/visibility';

function ProjectCard({ project }: { project: AdminProjectListItem }) {
  const stage = project.currentStage;
  const pct = stage?.progress.mode === 'fixed' ? stage.progress.pct : null;
  return (
    <li>
      <Link
        href={`/dashboard/projects/${project.id}`}
        className="block h-full rounded-2xl border border-line bg-white p-5 shadow-sm transition hover:border-brand/40 hover:shadow"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-xl font-semibold text-ink">{project.title}</h2>
          {project.status === 'archived' ? (
            <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">Arhivat</span>
          ) : (
            <VisibilityBadge visibility={project.visibility} />
          )}
        </div>
        <p className="mt-4 font-display text-3xl font-semibold text-ink">{formatLei(project.totalRaised)}</p>
        <p className="text-sm text-ink-soft">strânși în total</p>
        {stage && (
          <div className="mt-4">
            <p className="text-sm text-ink">{stage.title} <span className="text-ink-soft">(etapa în lucru)</span></p>
            {pct !== null && (
              <div className="mt-2 flex items-center gap-3">
                <div className="h-2 flex-1 rounded-full bg-slate-200" role="img" aria-label={`${pct} la sută`}>
                  <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                </div>
                <span className="text-sm font-semibold text-ink">{pct}%</span>
              </div>
            )}
          </div>
        )}
      </Link>
    </li>
  );
}

export default function ProjectsPage() {
  const { hasPermission, hasRole } = useAuth();
  const [projects, setProjects] = useState<AdminProjectListItem[] | null>(null);
  const [error, setError] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const canView = hasPermission('view_projects');
  // Archived projects are for the admin only, and only on request.
  const isAdmin = hasRole('admin');

  useEffect(() => {
    if (!canView) return;
    setError('');
    projectsApi.list(isAdmin && showArchived)
      .then(setProjects)
      .catch(e => setError(e instanceof Error ? e.message : 'Nu am putut încărca proiectele.'));
  }, [canView, isAdmin, showArchived]);

  if (!canView) return <AccessDenied />;

  const active = (projects ?? []).filter(p => p.status !== 'archived');
  const archived = (projects ?? []).filter(p => p.status === 'archived');

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">Proiecte</h1>
        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowArchived(v => !v)}
              aria-pressed={showArchived}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-line bg-white px-5 font-semibold text-ink hover:bg-slate-50"
            >
              <Archive className="h-5 w-5" aria-hidden="true" />
              {showArchived ? 'Ascunde arhivate' : 'Arată arhivate'}
            </button>
          )}
          {hasPermission('manage_projects') && (
            <Link href="/dashboard/projects/noua" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand px-6 font-semibold text-white hover:bg-brand-deep">
              <Plus className="h-5 w-5" aria-hidden="true" />
              Proiect nou
            </Link>
          )}
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {projects === null && !error && <p className="text-ink-soft">Se încarcă…</p>}
      {projects !== null && active.length === 0 && <p className="text-ink-soft">Nu există niciun proiect activ.</p>}
      {active.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{active.map(p => <ProjectCard key={p.id} project={p} />)}</ul>
      )}
      {showArchived && projects !== null && archived.length === 0 && <p className="text-ink-soft">Nu există proiecte arhivate.</p>}
      {showArchived && archived.length > 0 && (
        <section aria-labelledby="archived-projects" className="space-y-4">
          <h2 id="archived-projects" className="font-display text-xl font-semibold text-ink">Arhivate</h2>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{archived.map(p => <ProjectCard key={p.id} project={p} />)}</ul>
        </section>
      )}
    </div>
  );
}
