import { CERTIFICATE_STAFF_PERMISSIONS, hasAnyPermission } from './access.ts';

/** Links to the same groups of records that the dashboard counts. */
export type DashboardStat = 'registeredMembers' | 'relatives' | 'formerMembers' | 'pendingRegistrations' | 'pendingCertificates' | 'pendingAccountClaims';

export function dashboardStatHref(stat: DashboardStat, hasPermission: (permission: string) => boolean): string | undefined {
  switch (stat) {
    case 'registeredMembers':
      return hasPermission('view_members') ? '/dashboard/members?type=members&status=active' : undefined;
    case 'relatives':
      return hasPermission('view_members') ? '/dashboard/members?type=relatives&status=active' : undefined;
    case 'formerMembers':
      return hasPermission('view_members') ? '/dashboard/members?type=all&status=inactive' : undefined;
    case 'pendingRegistrations':
      return hasPermission('view_registrations') ? '/dashboard/registrations?status=pending&year=all' : undefined;
    case 'pendingCertificates':
      return hasAnyPermission(hasPermission, CERTIFICATE_STAFF_PERMISSIONS) ? '/dashboard/requests?status=pending&year=all' : undefined;
    case 'pendingAccountClaims':
      return hasPermission('approve_account_claims') ? '/dashboard/account-claims' : undefined;
  }
}
