import type { Role } from './singingTeams';

// Only scheduling staff can distinguish vocal parts. Public keys must also
// be identical so changing a part alone never triggers a notification.
const voice = { label: 'Voce', key: 'team:voice' };
const accompaniment = { label: 'Acompaniament', key: 'team:organ' };
const both = { label: 'Acompaniament și voce', key: 'team:organVoice' };
const roles = { lead: voice, backup: voice, organ: accompaniment, organLead: both, organBackup: both } satisfies Record<Role, typeof voice>;

export function memberSingingRole(role: Role) {
  return roles[role];
}

const byKey = new Map(Object.entries(roles).flatMap(([role, item]) => [
  ['team:' + role, item] as const, [item.key, item] as const,
]));

// Old notification logs retain their original keys for exact deletion.
export function memberScheduleRole(entry: { kind: string; role: string; roleKey: string }) {
  if (entry.kind !== 'singing') return entry;
  const item = byKey.get(entry.roleKey) ?? voice;
  return { role: 'Cântări – ' + item.label, roleKey: item.key };
}
