import type { AuditAction } from '../types/access';

export function displayNameFor(row: { member_name: string | null; display_name: string | null; email: string }): string {
  return row.member_name || row.display_name || row.email;
}

/** Accounts claimed by SMS get a placeholder address that cannot receive email. */
export function isPlaceholderEmail(email: string): boolean {
  return PLACEHOLDER_DOMAINS.some((domain) => email.toLowerCase().endsWith(`@${domain}`));
}

/** Reserved domain (RFC 2606) for new placeholder accounts. */
export const PLACEHOLDER_DOMAIN = 'temp.invalid';
/** Format used by accounts created before the domain became reserved; still recognized, never migrated. */
export const LEGACY_PLACEHOLDER_DOMAIN = 'temp.church.ro';
const PLACEHOLDER_DOMAINS = [PLACEHOLDER_DOMAIN, LEGACY_PLACEHOLDER_DOMAIN];

/** Every login a placeholder with this local part may exist under, newest format first. */
export function placeholderEmailVariants(localPart: string): string[] {
  return PLACEHOLDER_DOMAINS.map((domain) => `${localPart}@${domain}`);
}

export function initialsFor(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => word[0].toUpperCase())
    .join('');
}

export function describeAuditEntry(
  action: AuditAction,
  details: Record<string, unknown>,
  actorName: string | null,
  _targetName: string | null
): string {
  const role = String(details.roleName ?? '');
  if (!actorName && details.automatic && action === 'role_assigned') return `Rolul ${role} a fost dat automat`;
  const actor = actorName ?? 'Sistemul';
  const byMemberStatus = details.memberStatus ? ' odată cu schimbarea statusului de membru' : '';
  switch (action) {
    case 'role_assigned': return `${actor} i-a dat rolul ${role}`;
    case 'role_revoked': return `${actor} i-a scos rolul ${role}`;
    case 'role_created': return `${actor} a creat rolul ${role}`;
    case 'role_updated': return `${actor} a modificat rolul ${role}`;
    case 'role_deleted': return `${actor} a șters rolul ${role}`;
    case 'role_permissions_changed': return `${actor} a schimbat permisiunile rolului ${role}`;
    case 'user_invited': return `${actor} a creat contul prin invitație`;
    case 'user_deactivated': return `${actor} a dezactivat contul${byMemberStatus}`;
    case 'user_reactivated': return `${actor} a reactivat contul${byMemberStatus}`;
    case 'user_sessions_revoked': return `${actor} a deconectat contul de pe toate dispozitivele`;
    case 'password_reset_sent': return `${actor} a trimis un link de resetare a parolei`;
    case 'user_member_linked': return `${actor} a legat contul de fișa de membru`;
    case 'account_created': return `${actor} a creat contul din fișa de membru`;
    case 'user_email_changed': return `${actor} a schimbat emailul contului în ${String(details.to ?? '')}`;
    case 'recovery_kit_downloaded': return `${actor} a descărcat kitul de recuperare`;
  }
}
