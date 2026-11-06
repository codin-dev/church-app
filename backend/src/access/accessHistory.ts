import type { AuditAction } from '../types/access';
import type { FieldChangeDto, HistoryEntryDto } from '../audit/history';
import { describeAuditEntry } from './format';

export interface AccessAuditRow {
  id: number;
  action: AuditAction;
  details: Record<string, unknown> | null;
  actor_name: string | null;
  target_name: string | null;
  created_at: Date;
}

/** Whose page shows the entry: a role's page names the person, an account's page names the role. */
export type AccessHistoryView = 'role' | 'user';

const ROLE_FIELDS: Record<string, string> = { displayName: 'Nume', description: 'Descriere' };

const text = (value: unknown) => (value === null || value === undefined || value === '' ? null : String(value));

function roleEntryText(row: AccessAuditRow, actor: string, details: Record<string, unknown>): string {
  const target = row.target_name ?? 'un cont șters';
  switch (row.action) {
    case 'role_created': return `${actor} a creat rolul`;
    case 'role_updated': return `${actor} a modificat rolul`;
    case 'role_permissions_changed': return `${actor} a schimbat permisiunile rolului`;
    case 'role_assigned':
      return details.automatic && !row.actor_name ? `${actor} a dat rolul lui ${target}, automat` : `${actor} a dat rolul lui ${target}`;
    case 'role_revoked': return `${actor} a scos rolul de la ${target}`;
    case 'user_invited': return `${actor} a dat rolul lui ${target}, la invitație`;
    default: return `${actor} a schimbat rolul`;
  }
}

/**
 * An access-log row in the same shape as a member's history: who acted, and each change with
 * its value before and after. A permission or a role reads as held or not ("Nu" / "Da").
 */
export function toAccessHistoryEntry(
  row: AccessAuditRow, view: AccessHistoryView, catalog: Record<string, string> = {}
): HistoryEntryDto {
  const details = row.details ?? {};
  const actor = row.actor_name ?? (details.automatic ? 'Sistemul' : 'Autor necunoscut');
  const changes: FieldChangeDto[] = [];
  const change = (key: string, label: string, from: string | null, to: string | null) =>
    changes.push({ field: `${row.id}-${key}`, label, from, to });

  switch (row.action) {
    case 'role_updated': {
      const before = (details.before ?? {}) as Record<string, unknown>;
      const after = (details.after ?? {}) as Record<string, unknown>;
      for (const field of Object.keys(ROLE_FIELDS)) {
        if (field in before || field in after) change(field, ROLE_FIELDS[field], text(before[field]), text(after[field]));
      }
      break;
    }
    case 'role_permissions_changed':
      for (const name of (details.added ?? []) as string[]) change(name, catalog[name] ?? name, 'Nu', 'Da');
      for (const name of (details.removed ?? []) as string[]) change(name, catalog[name] ?? name, 'Da', 'Nu');
      break;
    case 'role_assigned':
    case 'role_revoked':
      if (view === 'user') {
        const held = row.action === 'role_assigned';
        change('role', `Rolul ${text(details.roleName) ?? ''}`.trim(), held ? 'Nu' : 'Da', held ? 'Da' : 'Nu');
      }
      break;
    case 'user_invited': {
      const roles = (details.roleNames ?? []) as string[];
      if (view === 'user' && roles.length) change('roles', 'Roluri', null, roles.join(', '));
      break;
    }
    case 'user_deactivated':
      change('active', 'Cont activ', 'Da', 'Nu');
      break;
    case 'user_reactivated':
      change('active', 'Cont activ', 'Nu', 'Da');
      break;
  }

  return {
    id: Number(row.id),
    actorName: row.actor_name,
    source: null,
    text: view === 'role'
      ? roleEntryText(row, actor, details)
      : describeAuditEntry(row.action, details, row.actor_name, row.target_name),
    changes,
    createdAt: row.created_at.toISOString(),
  };
}
