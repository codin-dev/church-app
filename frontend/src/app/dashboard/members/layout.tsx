'use client';

import { useAuth } from '@/contexts/AuthContext';

// Guards every /dashboard/members/* page: plain members (no view_members) must not reach the list or member files.
export default function MembersLayout({ children }: { children: React.ReactNode }) {
  const { hasPermission } = useAuth();

  if (!hasPermission('view_members')) {
    return (
      <div className="text-center py-12">
        <h1 className="font-display text-2xl font-semibold text-ink mb-4 tracking-tight">Acces interzis</h1>
        <p className="text-slate-600">Nu aveți permisiunea de a vizualiza membrii.</p>
      </div>
    );
  }

  return <>{children}</>;
}
