/** A row of "Activitate Recentă" (GET /dashboard/activity). */
export type ActivityType = 'registration' | 'certificate' | 'account_claim';

/**
 * The badge text of an activity row and the list it opens; no link when the viewer may not open that list.
 * (`/dashboard/requests` is open to every account: staff see all requests there.)
 */
export function activityKind(
  type: ActivityType,
  hasPermission: (permission: string) => boolean
): { label: string; href: string | null } {
  if (type === 'account_claim') {
    return { label: 'Activare cont', href: hasPermission('approve_account_claims') ? '/dashboard/account-claims' : null };
  }
  if (type === 'registration') {
    return { label: 'Înregistrare', href: hasPermission('view_registrations') ? '/dashboard/registrations' : null };
  }
  return { label: 'Adeverință', href: '/dashboard/requests' };
}
