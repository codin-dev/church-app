import type { Level, ZoneDef, ZoneState } from './api/access';

/** Either permission lets someone see and handle everyone's certificate requests. */
export const CERTIFICATE_STAFF_PERMISSIONS = ['issue_certificates', 'approve_certificates'];

export function hasAnyPermission(has: (permission: string) => boolean, permissions: string[]): boolean {
  return permissions.some(has);
}

// Mirrors of backend/src/access/zones.ts — same names and signatures, so the editor and the server agree.

const LEVEL_ORDER: Exclude<Level, 'none'>[] = ['view', 'edit', 'full'];

export function cumulativePermissions(zone: ZoneDef, level: Level): string[] {
  if (level === 'none') return [];
  const upTo = LEVEL_ORDER.slice(0, LEVEL_ORDER.indexOf(level) + 1);
  return upTo.flatMap(l => zone.levels[l] ?? []);
}

/** Every permission the zone controls, approval included. */
export function zoneOwnedPermissions(zone: ZoneDef): string[] {
  return [...LEVEL_ORDER.flatMap(l => zone.levels[l] ?? []), ...(zone.approve ? [zone.approve] : [])];
}

export function zoneStateFor(zone: ZoneDef, perms: ReadonlySet<string>): ZoneState {
  let level: Level = 'none';
  for (const l of LEVEL_ORDER) {
    if (!zone.levels[l]) continue;
    if (cumulativePermissions(zone, l).every(p => perms.has(p))) level = l;
    else break;
  }
  const covered = new Set(cumulativePermissions(zone, level));
  const custom = LEVEL_ORDER.flatMap(l => zone.levels[l] ?? []).some(p => perms.has(p) && !covered.has(p));
  return { zoneKey: zone.key, level, canApprove: !!zone.approve && perms.has(zone.approve), custom };
}

export function applyZoneSelection(current: string[], zone: ZoneDef, level: Level, canApprove: boolean): string[] {
  const owned = new Set(zoneOwnedPermissions(zone));
  const kept = current.filter(p => !owned.has(p));
  const added = cumulativePermissions(zone, level);
  if (canApprove && zone.approve) added.push(zone.approve);
  return [...kept, ...added];
}

export const LEVEL_LABELS: Record<Level, string> = { none: 'Nimic', view: 'Vede', edit: 'Editează', full: 'Complet' };

export function peopleCount(n: number): string {
  if (n === 1) return '1 om';
  return n >= 20 && (n % 100 === 0 || n % 100 >= 20) ? `${n} de oameni` : `${n} oameni`;
}
