import { invalidateAccess } from '../access/accessCache';
import { inTransaction } from '../access/transaction';
import { ADMIN_ONLY_PERMISSIONS, BASE_PERMISSIONS, ZONES, ZONE_GROUP_LABELS } from '../access/zones';
import { AccessRoleRepository } from '../repositories/AccessRoleRepository';
import { AccessAuditRepository } from '../repositories/AccessAuditRepository';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors';
import type { RoleDetailDto, RoleSummaryDto, WhoCanDto, ZoneDef, ZoneGroup } from '../types/access';
import { loadLeaderWords } from './leaderWords';

type Deps = { roles: AccessRoleRepository; audit: Pick<AccessAuditRepository, 'insert'> };

export interface RoleInput {
  displayName: string;
  description: string | null;
  permissions: string[];
}

/** ASCII snake_case key for a new role, unique among `taken`. */
export function roleKeyFrom(displayName: string, taken: Set<string>): string {
  const base = displayName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'role';
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

export class AccessRoleService {
  private deps: Deps;

  constructor(deps?: Deps) {
    this.deps = deps ?? { roles: new AccessRoleRepository(), audit: new AccessAuditRepository() };
  }

  list(): Promise<RoleSummaryDto[]> {
    return this.deps.roles.listSummaries();
  }

  async get(id: number): Promise<RoleDetailDto> {
    const role = await this.deps.roles.findById(id);
    if (!role) throw new NotFoundError('Rolul nu există.');
    return role;
  }

  async zones(): Promise<{ zones: ZoneDef[]; groupLabels: Record<ZoneGroup, string>; descriptions: Record<string, string> }> {
    const leader = await loadLeaderWords();
    // The agenda is the leaders' own: its zone carries what the church calls them
    const zones = ZONES.map(zone => (zone.key === 'agenda' ? { ...zone, label: `Agenda ${leader.ofThePlural}` } : zone));
    return { zones, groupLabels: ZONE_GROUP_LABELS, descriptions: await this.deps.roles.permissionCatalog() };
  }

  async whoCan(permission: string): Promise<WhoCanDto> {
    const catalog = await this.deps.roles.permissionCatalog();
    if (!catalog[permission]) throw new ValidationError(`Permisiune necunoscută: ${permission}`);
    return this.deps.roles.whoCan(permission, catalog[permission]);
  }

  async create(actorId: number, input: RoleInput): Promise<RoleDetailDto> {
    const displayName = input.displayName.trim();
    if (!displayName) throw new ValidationError('Numele rolului este obligatoriu.');
    await this.validatePermissions(input.permissions);
    if (await this.deps.roles.existsDisplayName(displayName)) throw new ConflictError('Există deja un rol cu acest nume.');
    const key = roleKeyFrom(displayName, await this.deps.roles.allKeys());
    const permissions = [...new Set([...input.permissions, ...BASE_PERMISSIONS])].sort();
    const id = await inTransaction(async client => {
      const roleId = await this.deps.roles.create(client, { key, displayName, description: input.description });
      await this.deps.roles.setPermissions(client, roleId, permissions);
      await this.deps.audit.insert(client, {
        actorUserId: actorId, action: 'role_created', targetRoleId: roleId, details: { roleName: displayName },
      });
      return roleId;
    });
    return this.get(id);
  }

  async update(actorId: number, id: number, input: Partial<RoleInput>): Promise<RoleDetailDto> {
    const role = await this.get(id);
    if (role.isAdmin) throw new ValidationError('Rolul Administrator are acces complet și nu se poate modifica.');
    // System roles keep their name: the app and people refer to them by it.
    const displayName = role.isSystem ? undefined : input.displayName?.trim() || undefined;
    if (displayName && displayName !== role.displayName && await this.deps.roles.existsDisplayName(displayName, id)) {
      throw new ConflictError('Există deja un rol cu acest nume.');
    }
    let next: string[] | null = null;
    if (input.permissions) {
      await this.validatePermissions(input.permissions);
      const kept = role.permissions.filter(p => BASE_PERMISSIONS.includes(p));
      next = [...new Set([...input.permissions, ...kept])].sort();
    }
    const added = next ? next.filter(p => !role.permissions.includes(p)) : [];
    const removed = next ? role.permissions.filter(p => !next!.includes(p)) : [];
    const roleName = displayName ?? role.displayName;
    // The editor sends every field on each save; only real changes are written and logged.
    const description = input.description === undefined ? undefined : input.description?.trim() || null;
    const before: { displayName?: string; description?: string | null } = {};
    const after: typeof before = {};
    if (displayName !== undefined && displayName !== role.displayName) {
      before.displayName = role.displayName;
      after.displayName = displayName;
    }
    if (description !== undefined && description !== role.description) {
      before.description = role.description;
      after.description = description;
    }

    await inTransaction(async client => {
      if (Object.keys(after).length) {
        await this.deps.roles.update(client, id, { displayName: after.displayName, description: after.description });
        await this.deps.audit.insert(client, {
          actorUserId: actorId, action: 'role_updated', targetRoleId: id, details: { roleName, before, after },
        });
      }
      if (next && (added.length || removed.length)) {
        await this.deps.roles.setPermissions(client, id, next);
        await this.deps.audit.insert(client, {
          actorUserId: actorId, action: 'role_permissions_changed', targetRoleId: id, details: { roleName, added, removed },
        });
      }
    });
    if (added.length || removed.length) invalidateAccess();
    return this.get(id);
  }

  async duplicate(actorId: number, id: number): Promise<RoleDetailDto> {
    const role = await this.get(id);
    if (role.isAdmin) throw new ValidationError('Rolul Administrator are acces complet și nu se poate copia.');
    let displayName = `Copie a ${role.displayName}`;
    for (let n = 2; await this.deps.roles.existsDisplayName(displayName); n++) {
      displayName = `Copie a ${role.displayName} ${n}`;
    }
    return this.create(actorId, { displayName, description: role.description, permissions: role.permissions });
  }

  async remove(actorId: number, id: number): Promise<void> {
    const role = await this.get(id);
    if (role.isSystem || role.isAdmin) throw new ValidationError('Rolurile de bază nu se pot șterge.');
    await inTransaction(async client => {
      const userIds = await this.deps.roles.delete(client, id);
      await this.deps.audit.insert(client, {
        actorUserId: actorId, action: 'role_deleted', details: { roleName: role.displayName, userIds },
      });
    });
    invalidateAccess();
  }

  private async validatePermissions(permissions: string[]): Promise<void> {
    if (permissions.some(p => ADMIN_ONLY_PERMISSIONS.includes(p))) {
      throw new ValidationError('Accesul la utilizatori și roluri e rezervat administratorilor.');
    }
    const catalog = await this.deps.roles.permissionCatalog();
    const unknown = permissions.find(p => !catalog[p]);
    if (unknown) throw new ValidationError(`Permisiune necunoscută: ${unknown}`);
  }
}
