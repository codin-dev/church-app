import { dashboardStatHref } from './dashboardNavigation.ts';

/** A row of "Activitate Recentă" (GET /dashboard/activity). */
export type ActivityType = 'registration' | 'certificate' | 'account_claim';

/**
 * The badge text of an activity row and the list it opens; no link when the viewer may not open that list.
 */
export function activityKind(
  type: ActivityType,
  hasPermission: (permission: string) => boolean
): { label: string; href: string | null } {
  if (type === 'account_claim') {
    return { label: 'Activare cont', href: dashboardStatHref('pendingAccountClaims', hasPermission) ?? null };
  }
  if (type === 'registration') {
    return { label: 'Înregistrare', href: dashboardStatHref('pendingRegistrations', hasPermission) ?? null };
  }
  return { label: 'Adeverință', href: dashboardStatHref('pendingCertificates', hasPermission) ?? null };
}
