interface AccessSubject {
  roles: string[];
  permissions: string[];
}

export const ADMIN_ROLE = 'admin';

export function isAdmin(user: AccessSubject): boolean {
  return user.roles.includes(ADMIN_ROLE);
}

/** The admin role passes every check, including permissions added after it was seeded. */
export function hasPermission(user: AccessSubject, permission: string): boolean {
  return isAdmin(user) || user.permissions.includes(permission);
}

export function canViewAllCertificateRequests(user: AccessSubject): boolean {
  return hasPermission(user, 'issue_certificates') || hasPermission(user, 'approve_certificates');
}
