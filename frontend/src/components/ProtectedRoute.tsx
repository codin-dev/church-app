'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredPermission?: string;
  requiredRole?: string;
}

export default function ProtectedRoute({
  children,
  requiredPermission,
  requiredRole
}: ProtectedRouteProps) {
  const { user, loading, hasPermission } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      // Redirect to login with current URL as redirectUrl
      const currentPath = window.location.pathname + window.location.search;
      const loginUrl = `/login?redirectUrl=${encodeURIComponent(currentPath)}`;
      router.push(loginUrl);
    }

    if (!loading && user) {
      if (requiredPermission && !hasPermission(requiredPermission)) {
        router.push('/dashboard');
      }
      if (requiredRole && !user.roles.includes(requiredRole)) {
        router.push('/dashboard');
      }
    }
  }, [user, loading, router, requiredPermission, requiredRole, hasPermission]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand mx-auto"></div>
          <p className="mt-4 text-slate-600">Se încarcă...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return <>{children}</>;
}
