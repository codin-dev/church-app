'use client';

import { useAuth } from '@/contexts/AuthContext';
import Link from 'next/link';
import { FileText, Info, ScrollText, User, UserCheck, UserPlus, Users, UsersRound } from 'lucide-react';
import { activityKind } from '@/lib/dashboardActivity';
import { dashboardStatHref } from '@/lib/dashboardNavigation';
import AccentRule from '@/components/ui/AccentRule';
import StatTile from '@/components/ui/StatTile';
import { useState, useEffect } from 'react';
import { api } from '@/lib/api';
import MemberProjectsCard from '@/components/projects/MemberProjectsCard';
import MySchedulesCard from '@/components/schedules/MySchedulesCard';

export default function DashboardPage() {
  const { user, hasPermission } = useAuth();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    totalMembers: 0,
    registeredMembers: 0,
    relatives: 0,
    pendingRegistrations: 0,
    pendingCertificates: 0,
    formerMembers: 0,
    pendingAccountClaims: 0,
    reportsGenerated: 0,
  });
  const [activity, setActivity] = useState<any[]>([]);

  const canViewDashboard = hasPermission('view_dashboard');

  useEffect(() => {
    if (canViewDashboard) {
      loadDashboardData();
    } else {
      setLoading(false);
    }
  }, [canViewDashboard]);

  const loadDashboardData = async () => {
    setLoading(true);
    try {
      const [statsResponse, activityResponse] = await Promise.all([
        api.get<any>('/dashboard/statistics'),
        api.get<any>('/dashboard/activity?limit=5'),
      ]);

      if (statsResponse.success && statsResponse.data) {
        setStats(statsResponse.data);
      }

      if (activityResponse.success && activityResponse.data) {
        setActivity(activityResponse.data);
      }
    } catch (error) {
      console.error('Failed to load dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  const canApproveClaims = hasPermission('approve_account_claims');
  const statCards: { label: string; value: string; icon: typeof User; tile: string; href?: string }[] = [
    { label: 'Membri Înregistrați Activi', value: stats.registeredMembers.toString(), icon: User, tile: 'bg-brand-50 text-brand-ink', href: dashboardStatHref('registeredMembers', hasPermission) },
    { label: 'Aparținători Activi', value: stats.relatives.toString(), icon: UsersRound, tile: 'bg-brand-50 text-brand-ink', href: dashboardStatHref('relatives', hasPermission) },
    { label: 'Foști Membri', value: stats.formerMembers.toString(), icon: Users, tile: 'bg-slate-100 text-slate-600', href: dashboardStatHref('formerMembers', hasPermission) },
    { label: 'Cereri Înregistrare', value: stats.pendingRegistrations.toString(), icon: UserPlus, tile: 'bg-amber-50 text-amber-900', href: dashboardStatHref('pendingRegistrations', hasPermission) },
    { label: 'Cereri Adeverințe', value: stats.pendingCertificates.toString(), icon: ScrollText, tile: 'bg-amber-50 text-amber-900', href: dashboardStatHref('pendingCertificates', hasPermission) },
    ...(canApproveClaims ? [{
      label: 'Cereri Activare', value: (stats.pendingAccountClaims ?? 0).toString(), icon: UserCheck,
      tile: 'bg-amber-50 text-amber-900', href: dashboardStatHref('pendingAccountClaims', hasPermission),
    }] : []),
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
      </div>
    );
  }

  // Member dashboard (simple view)
  if (!canViewDashboard) {
    return (
      <div>
        <div className="mb-8">
          <p className="mb-3 text-sm font-semibold uppercase tracking-[0.16em] text-brand-ink">Portalul membrilor</p>
          <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">Dashboard</h1>
          <AccentRule className="mt-4" />
          <p className="text-slate-600 mt-4">
            Bine ai venit, {user?.email}!
          </p>
        </div>

        <MySchedulesCard />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Link href="/dashboard/profile" className="group block bg-white rounded-2xl shadow-sm p-6 border border-line transition hover:border-brand-200 hover:bg-brand-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
            <div className="flex items-center gap-4 mb-4">
              <div className="bg-brand-50 text-brand-ink w-12 h-12 rounded-2xl flex items-center justify-center">
                <User className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Profilul Meu</h2>
                <p className="text-sm text-slate-600">Vizualizează și actualizează datele tale</p>
              </div>
            </div>
            <span className="flex items-center justify-center w-full text-center bg-brand text-white py-2 px-4 rounded-xl group-hover:bg-brand-deep transition min-h-12">
              Vezi Profil
            </span>
          </Link>

          <Link href="/dashboard/requests" className="group block bg-white rounded-2xl shadow-sm p-6 border border-line transition hover:border-brand-200 hover:bg-brand-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
            <div className="flex items-center gap-4 mb-4">
              <div className="bg-amber-50 text-amber-900 w-12 h-12 rounded-2xl flex items-center justify-center">
                <ScrollText className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Adeverințele Mele</h2>
                <p className="text-sm text-slate-600">Solicită sau vizualizează adeverințe</p>
              </div>
            </div>
            <span className="flex items-center justify-center w-full text-center bg-brand text-white py-2 px-4 rounded-xl group-hover:bg-brand-deep transition min-h-12">
              Vezi Adeverințe
            </span>
          </Link>

          <MemberProjectsCard />
        </div>

        <div className="mt-6 bg-brand-50 border border-brand-200 rounded-2xl p-5">
          <h3 className="flex items-center gap-2 text-base font-semibold text-brand-ink mb-1">
            <Info className="h-5 w-5" aria-hidden="true" /> Informații
          </h3>
          <p className="text-brand-ink">
            Bine ai venit în portalul membrilor! Aici poți accesa profilul tău,
            solicita adeverințe și gestiona datele tale personale.
          </p>
        </div>
      </div>
    );
  }

  // Admin/Pastor/Secretary dashboard (full statistics)
  return (
    <div>
      <div className="mb-8">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.16em] text-brand-ink">Secretariat</p>
        <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">Dashboard</h1>
        <AccentRule className="mt-4" />
        <p className="text-slate-600 mt-4">
          Bine ai venit, {user?.email}!
        </p>
      </div>

      <MySchedulesCard />

      <div className={`grid grid-cols-2 md:grid-cols-3 ${statCards.length > 5 ? 'xl:grid-cols-6' : 'xl:grid-cols-5'} gap-4 mb-8`}>
        {statCards.map((stat) => (
          <StatTile key={stat.label} label={stat.label} value={stat.value} icon={stat.icon} tone={stat.tile} href={stat.href} />
        ))}
      </div>

      <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
        <h2 className="text-xl font-semibold text-slate-900 mb-4">
          Activitate Recentă
        </h2>
        {activity.length === 0 ? (
          <p className="text-slate-600">
            Nu există activitate recentă de afișat.
          </p>
        ) : (
          <div className="space-y-3">
            {activity.map((item, index) => {
              const kind = activityKind(item.type, hasPermission);
              const row = (
                <>
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-slate-600 border border-line" aria-hidden="true">
                      {item.type === 'registration' ? <UserPlus className="h-4 w-4" />
                        : item.type === 'account_claim' ? <UserCheck className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                    </span>
                    <div>
                      <p className="text-sm font-medium text-slate-900">{item.description}</p>
                      <p className="text-xs text-slate-500">
                        {new Date(item.timestamp).toLocaleString('ro-RO')}
                      </p>
                    </div>
                  </div>
                  <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                    item.type === 'certificate'
                      ? 'bg-amber-50 text-amber-900 border-amber-100'
                      : 'bg-brand-50 text-brand-ink border-brand-200'
                  }`}>
                    {kind.label}
                  </span>
                </>
              );
              const rowClass = 'flex items-center justify-between p-3 bg-slate-50 rounded-xl';
              return kind.href ? (
                <Link key={index} href={kind.href} className={`${rowClass} transition hover:bg-brand-50 focus:outline-none focus:ring-4 focus:ring-brand-100`}>
                  {row}
                </Link>
              ) : (
                <div key={index} className={rowClass}>{row}</div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
