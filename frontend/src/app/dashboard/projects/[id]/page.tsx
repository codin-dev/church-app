'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Coins, ExternalLink, HandCoins, Link2, ListChecks, Presentation, TrendingUp } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { projectsApi, type AdminProjectDto, type AdminStageDto, type ProjectVisibility } from '@/lib/api/projects';
import { currentMonthInBucharest, formatLei, formatMonthLongRo } from '@/lib/projectFormat';
import StatTile from '@/components/ui/StatTile';
import AccessDenied from '@/components/projects/admin/AccessDenied';
import ProjectForm from '@/components/projects/admin/ProjectForm';
import RecentContributions from '@/components/projects/admin/RecentContributions';
import StagesTable from '@/components/projects/admin/StagesTable';
import VisibilitySwitch from '@/components/projects/admin/VisibilitySwitch';

const btn = 'inline-flex min-h-12 items-center gap-2 rounded-xl border border-line bg-white px-5 font-semibold text-ink hover:bg-ground disabled:cursor-not-allowed disabled:opacity-60';

export default function ProjectPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const { hasPermission } = useAuth();
  const canView = hasPermission('view_projects');
  const canManage = hasPermission('manage_projects');
  const [project, setProject] = useState<AdminProjectDto | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(false);
  const [busyStageId, setBusyStageId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setProject(await projectsApi.get(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nu am putut încărca proiectul.');
    }
  }, [id]);

  useEffect(() => {
    if (canView) void load();
  }, [canView, load]);

  if (!canView) return <AccessDenied />;
  if (error && !project) return <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p>;
  if (!project) return <p className="text-ink-soft">Se încarcă…</p>;

  const fail = (e: unknown) => {
    setNotice('');
    setError(e instanceof Error ? e.message : 'Modificarea nu a putut fi salvată.');
  };

  const changeVisibility = async (visibility: ProjectVisibility) => {
    setError('');
    try {
      await projectsApi.update(id, { visibility });
      setProject({ ...project, visibility });
      setNotice('Vizibilitatea a fost salvată.');
    } catch (e) {
      fail(e);
    }
  };

  const togglePublic = async (stage: AdminStageDto) => {
    setError('');
    setBusyStageId(stage.id);
    try {
      await projectsApi.updateStage(id, stage.id, { isPublic: !stage.isPublic });
      setProject(p => p && { ...p, stages: p.stages.map(s => (s.id === stage.id ? { ...s, isPublic: !s.isPublic } : s)) });
    } catch (e) {
      fail(e);
    } finally {
      setBusyStageId(null);
    }
  };

  const moveStage = async (index: number, direction: -1 | 1) => {
    setError('');
    const stages = [...project.stages];
    [stages[index], stages[index + direction]] = [stages[index + direction], stages[index]];
    try {
      await projectsApi.reorderStages(id, stages.map(s => s.id));
      await load();
    } catch (e) {
      fail(e);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/proiecte/${project.slug}`);
      setNotice('Link-ul a fost copiat.');
    } catch {
      setError('Nu am putut copia link-ul.');
    }
  };

  const current = project.stages.find(s => s.status === 'active');
  const currentValue = !current ? '—' : current.progress.mode === 'fixed' ? `${current.progress.pct}%` : formatLei(current.raised);
  const month = formatMonthLongRo(currentMonthInBucharest());
  const isPublic = project.visibility === 'public';

  return (
    <div className="min-w-0 space-y-6 [overflow-wrap:anywhere]">
      <nav aria-label="Navigare" className="text-sm text-ink-soft">
        <Link href="/dashboard/projects" className="hover:underline">Proiecte</Link> / {project.title}
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">{project.title}</h1>
          <span aria-hidden="true" className="mt-2 block h-0.5 w-12 bg-accent" />
        </div>
        {canManage && !editing && (
          <button type="button" onClick={() => setEditing(true)} className={btn}>Editează proiectul</button>
        )}
      </div>

      {editing ? (
        <ProjectForm
          initial={{ title: project.title, slug: project.slug, description: project.description, contributionInfo: project.contributionInfo }}
          submitLabel="Salvează"
          onCancel={() => setEditing(false)}
          onSubmit={async values => {
            await projectsApi.update(id, values);
            await load();
            setEditing(false);
            setNotice('Proiectul a fost salvat.');
          }}
          onArchive={project.status === 'archived' ? undefined : async () => {
            await projectsApi.update(id, { status: 'archived' });
            await load();
            setEditing(false);
            setNotice('Proiectul a fost arhivat.');
          }}
          onReactivate={project.status !== 'archived' ? undefined : async () => {
            await projectsApi.update(id, { status: 'active' });
            await load();
            setEditing(false);
            setNotice('Proiectul a fost reactivat.');
          }}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <VisibilitySwitch value={project.visibility} onChange={changeVisibility} disabled={!canManage} />
            <a href={`/proiecte/${project.slug}/prezentare`} target="_blank" rel="noopener noreferrer" className={btn}>
              <Presentation className="h-5 w-5" aria-hidden="true" />
              Prezintă pe proiector
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
            <button type="button" onClick={copyLink} disabled={!isPublic} aria-describedby={isPublic ? undefined : 'copy-hint'} className={btn}>
              <Link2 className="h-5 w-5" aria-hidden="true" />
              Copiază link-ul public
            </button>
            {hasPermission('manage_contributions') && (
              <Link href={`/dashboard/projects/${id}/contributii/noua`} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand px-5 font-semibold text-white hover:bg-brand-deep">
                <HandCoins className="h-5 w-5" aria-hidden="true" />
                Adaugă contribuție
              </Link>
            )}
          </div>
          {!isPublic && (
            <p id="copy-hint" className="text-sm text-ink-soft">
              Link-ul public se poate copia doar când proiectul e „Public”.
            </p>
          )}
        </>
      )}

      <div aria-live="polite">
        {notice && <p className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-900">{notice}</p>}
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Strâns în total pentru proiect" value={formatLei(project.totalRaised)} icon={Coins} />
        <StatTile label={`${current?.title ?? 'Nicio etapă'} (etapa în lucru)`} value={currentValue} icon={TrendingUp} />
        <StatTile label={`Strâns în ${month}`} value={formatLei(project.raisedThisMonth)} icon={HandCoins} />
        <StatTile label="Contribuții înregistrate" value={project.contributionCount.toLocaleString('ro-RO')} icon={ListChecks} />
      </div>

      <section aria-labelledby="stages-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="stages-heading" className="font-display text-xl font-semibold text-ink">Etapele proiectului</h2>
          {canManage && (
            <Link href={`/dashboard/projects/${id}/etape/noua`} className={btn}>Etapă nouă</Link>
          )}
        </div>
        <StagesTable
          projectId={id}
          stages={project.stages}
          canManage={canManage}
          busyStageId={busyStageId}
          onTogglePublic={togglePublic}
          onMove={moveStage}
        />
      </section>

      <RecentContributions projectId={id} items={project.recentContributions} />
    </div>
  );
}
