/**
 * Who may work with confidential letters on the Scrisori page. Pastors (role "pastor") write, issue and read them;
 * everyone else, the admin included, does not see them there. A pastor may give one letter to chosen members, who read
 * it from Documentele mele. This sits outside hasPermission on purpose: the admin role passes every permission check,
 * and roles are managed by the admin.
 */
export type ConfidentialAccess = 'full' | 'none';

export const PASTOR_ROLE = 'pastor';

/** What the registry shows for a confidential letter, to everyone */
export const CONFIDENTIAL_SUBJECT = 'Scrisoare confidențială';

export function confidentialAccess(user: { id: number; roles: string[] }): ConfidentialAccess {
  return user.roles.includes(PASTOR_ROLE) ? 'full' : 'none';
}

export function canSeeLetter(isConfidential: boolean, access: ConfidentialAccess): boolean {
  return !isConfidential || access === 'full';
}

export function canWriteLetter(isConfidential: boolean, access: ConfidentialAccess): boolean {
  return !isConfidential || access === 'full';
}
