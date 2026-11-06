'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { projectsApi } from '@/lib/api/projects';
import ProjectForm from '@/components/projects/admin/ProjectForm';
import AccessDenied from '@/components/projects/admin/AccessDenied';

export default function NewProjectPage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  if (!hasPermission('manage_projects')) return <AccessDenied />;

  return (
    <div className="space-y-6">
      <nav aria-label="Navigare" className="text-sm text-ink-soft">
        <Link href="/dashboard/projects" className="hover:underline">Proiecte</Link> / Proiect nou
      </nav>
      <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">Proiect nou</h1>
      <ProjectForm
        submitLabel="Creează proiectul"
        onCancel={() => router.push('/dashboard/projects')}
        onSubmit={async values => {
          const created = await projectsApi.create({ ...values, visibility: 'draft', status: 'active' });
          router.push(`/dashboard/projects/${created.id}`);
        }}
      />
    </div>
  );
}
