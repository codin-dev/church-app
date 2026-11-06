'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { projectsApi, type AdminContributionDto, type AdminProjectDto, type ContributionKind } from '@/lib/api/projects';
import Pagination from '@/components/ui/Pagination';
import AccessDenied from '@/components/projects/admin/AccessDenied';
import ContributionsTable from '@/components/projects/admin/ContributionsTable';
import { fieldClass } from '@/components/projects/admin/ThresholdEditor';

const LIMIT = 20;

export default function ContributionsListPage() {
  const id = Number(useParams<{ id: string }>().id);
  const { hasPermission } = useAuth();
  // The contributions API requires manage_contributions, so view_projects alone is not enough here.
  const canView = hasPermission('manage_contributions');
  const canAdd = hasPermission('manage_contributions');
  const [project, setProject] = useState<AdminProjectDto | null>(null);
  const [items, setItems] = useState<AdminContributionDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [stage, setStage] = useState('');
  const [kind, setKind] = useState<ContributionKind | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (canView) projectsApi.get(id).then(setProject).catch(e => setError(e instanceof Error ? e.message : 'Nu am putut încărca proiectul.'));
  }, [canView, id]);

  useEffect(() => {
    if (!canView) return;
    let stale = false;
    projectsApi.listContributions(id, {
      stageId: stage === 'none' ? 'none' : stage ? Number(stage) : undefined,
      kind: kind || undefined, from: from || undefined, to: to || undefined, page, limit: LIMIT,
    }).then(r => {
      if (stale) return;
      setItems(r.items);
      setTotal(r.total);
      setError('');
    }).catch(e => !stale && setError(e instanceof Error ? e.message : 'Nu am putut încărca contribuțiile.'));
    return () => { stale = true; };
  }, [canView, id, stage, kind, from, to, page]);

  if (!canView) return <AccessDenied />;
  const filter = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  const label = 'block text-sm font-semibold text-ink';

  return (
    <div className="space-y-6">
      <nav aria-label="Navigare" className="text-sm text-ink-soft">
        <Link href="/dashboard/projects" className="hover:underline">Proiecte</Link> /{' '}
        <Link href={`/dashboard/projects/${id}`} className="hover:underline">{project?.title ?? 'Proiect'}</Link> / Contribuții
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">Contribuții</h1>
          <span aria-hidden="true" className="mt-2 block h-0.5 w-12 bg-accent" />
        </div>
        {canAdd && (
          <Link href={`/dashboard/projects/${id}/contributii/noua`} className="inline-flex min-h-12 items-center rounded-xl bg-brand px-5 font-semibold text-white hover:bg-brand-deep">
            Adaugă contribuție
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <label htmlFor="f-stage" className={label}>Etapa</label>
          <select id="f-stage" value={stage} onChange={e => filter(setStage)(e.target.value)} className={`${fieldClass} mt-1`}>
            <option value="">Toate etapele</option>
            {project?.stages.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
            <option value="none">Proiectul în general</option>
          </select>
        </div>
        <div>
          <label htmlFor="f-kind" className={label}>Tipul</label>
          <select id="f-kind" value={kind} onChange={e => filter(setKind)(e.target.value as ContributionKind | '')} className={`${fieldClass} mt-1`}>
            <option value="">Toate</option>
            <option value="individual">De la o persoană</option>
            <option value="aggregate">Colectă</option>
          </select>
        </div>
        <div>
          <label htmlFor="f-from" className={label}>De la data</label>
          <input id="f-from" type="date" value={from} max={to || undefined} onChange={e => filter(setFrom)(e.target.value)} className={`${fieldClass} mt-1`} />
        </div>
        <div>
          <label htmlFor="f-to" className={label}>Până la data</label>
          <input id="f-to" type="date" value={to} min={from || undefined} onChange={e => filter(setTo)(e.target.value)} className={`${fieldClass} mt-1`} />
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      <p className="text-sm text-ink-soft">{total.toLocaleString('ro-RO')} {total === 1 ? 'contribuție' : 'contribuții'}</p>
      <ContributionsTable projectId={id} items={items} />
      {total > LIMIT && <Pagination currentPage={page} totalPages={Math.ceil(total / LIMIT)} onPageChange={setPage} />}
    </div>
  );
}
