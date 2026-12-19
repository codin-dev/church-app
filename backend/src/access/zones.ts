import type { EffectiveAccessDto, Level, RoleRef, ZoneDef, ZoneGroup, ZoneState } from '../types/access';

/**
 * Areas of the app as the church sees them, mapped onto the technical permissions.
 * A permission added by a future migration must be added here too (zones.test.ts fails otherwise).
 */
export const ZONES: ZoneDef[] = [
  { key: 'songs', group: 'ministry', label: 'Cântări și program serviciu',
    levels: { view: ['view_songs'], edit: ['manage_songs'], full: ['manage_song_categories'] } },
  { key: 'singing_groups', group: 'ministry', label: 'Trupe de cântări', levels: { full: ['manage_singing_groups'] } },
  { key: 'schedules', group: 'ministry', label: 'Programări slujitori', levels: { full: ['manage_schedules'] } },
  { key: 'agenda', group: 'ministry', label: 'Agenda', levels: { view: ['view_agenda'], full: ['manage_agenda'] } },
  { key: 'events', group: 'ministry', label: 'Evenimente', levels: { view: ['view_events'], full: ['manage_events'] } },

  { key: 'members', group: 'secretariat', label: 'Membri și familii',
    levels: { view: ['view_members'], edit: ['edit_members', 'manage_members'], full: ['delete_members'] } },
  { key: 'community_map', group: 'secretariat', label: 'Harta comunității',
    levels: { view: ['view_community_map'], full: ['view_map_locations'] } },
  { key: 'registrations', group: 'secretariat', label: 'Cereri de înregistrare',
    levels: { view: ['view_registrations'] }, approve: 'approve_registrations' },
  { key: 'account_claims', group: 'secretariat', label: 'Cereri de activare cont',
    levels: { full: ['approve_account_claims'] } },
  // view_certificates is a base permission (own certificates), so this zone has no "view" level.
  { key: 'certificates', group: 'secretariat', label: 'Adeverințe',
    levels: { edit: ['issue_certificates'] }, approve: 'approve_certificates' },
  { key: 'letters', group: 'secretariat', label: 'Scrisori',
    levels: { view: ['view_letters'], edit: ['issue_letters'], full: ['manage_letter_templates'] } },
  { key: 'meeting_minutes', group: 'secretariat', label: 'Procese verbale',
    levels: {
      view: ['view_meeting_minutes'],
      edit: ['create_meeting_minutes', 'edit_meeting_minutes'],
      full: ['delete_meeting_minutes', 'manage_meeting_minutes'],
    },
    approve: 'approve_meeting_minutes' },
  { key: 'document_registry', group: 'secretariat', label: 'Registru de intrare-ieșire',
    levels: { view: ['view_document_registry'], edit: ['take_registry_numbers'], full: ['manage_document_registry'] },
    approve: 'cancel_registry_numbers', approveLabel: 'poate anula numere' },
  { key: 'baptism_requests', group: 'secretariat', label: 'Cereri de botez',
    levels: { view: ['view_baptism_requests'], full: ['manage_baptism_requests'] }, approve: 'approve_baptism_requests' },
  { key: 'secretariat_reports', group: 'secretariat', label: 'Rapoarte de secretariat',
    levels: { view: ['view_secretariat_reports'], full: ['manage_secretariat_reports'] } },
  { key: 'committees', group: 'secretariat', label: 'Comitete',
    levels: { view: ['view_committees', 'view_committees_history'], full: ['manage_committees'] } },
  { key: 'documents', group: 'secretariat', label: 'Documente', levels: { full: ['manage_documents'] } },

  { key: 'bulk_messages', group: 'communication', label: 'Mesaje în masă', levels: { full: ['send_bulk_messages'] } },
  { key: 'reports', group: 'communication', label: 'Rapoarte și export',
    levels: { view: ['generate_reports'], full: ['export_data'] } },
  { key: 'dashboard', group: 'communication', label: 'Panou cu statistici', levels: { view: ['view_dashboard'] } },

  { key: 'inventory', group: 'assets', label: 'Inventar', levels: { view: ['view_inventory'], full: ['manage_inventory'] } },
  { key: 'projects', group: 'assets', label: 'Proiecte',
    levels: { view: ['view_projects'], edit: ['manage_contributions'], full: ['manage_projects'] } },

  { key: 'settings', group: 'admin', label: 'Setări biserică', levels: { full: ['manage_settings'] } },
];

export const ZONE_GROUP_LABELS: Record<ZoneGroup, string> = {
  ministry: 'Slujire & program',
  secretariat: 'Secretariat',
  communication: 'Comunicare & rapoarte',
  assets: 'Bunuri & proiecte',
  admin: 'Administrare',
};

/** Only the Admin role holds these; they never appear in the role editor. */
export const ADMIN_ONLY_PERMISSIONS = ['view_users', 'manage_users', 'manage_roles'];

/** Granted to everyone for their own data; kept on roles untouched by the editor. */
export const BASE_PERMISSIONS = ['view_certificates'];

const LEVEL_ORDER: Exclude<Level, 'none'>[] = ['view', 'edit', 'full'];

export function cumulativePermissions(zone: ZoneDef, level: Level): string[] {
  if (level === 'none') return [];
  const upTo = LEVEL_ORDER.slice(0, LEVEL_ORDER.indexOf(level) + 1);
  return upTo.flatMap(l => zone.levels[l] ?? []);
}

function zonePermissions(zone: ZoneDef): string[] {
  return LEVEL_ORDER.flatMap(l => zone.levels[l] ?? []);
}

export function zoneStateFor(zone: ZoneDef, perms: ReadonlySet<string>): ZoneState {
  let level: Level = 'none';
  for (const l of LEVEL_ORDER) {
    if (!zone.levels[l]) continue;
    if (cumulativePermissions(zone, l).every(p => perms.has(p))) level = l;
    else break;
  }
  const covered = new Set(cumulativePermissions(zone, level));
  const custom = zonePermissions(zone).some(p => perms.has(p) && !covered.has(p));
  return { zoneKey: zone.key, level, canApprove: !!zone.approve && perms.has(zone.approve), custom };
}

export function applyZoneSelection(current: string[], zone: ZoneDef, level: Level, canApprove: boolean): string[] {
  const owned = new Set([...zonePermissions(zone), ...(zone.approve ? [zone.approve] : [])]);
  const kept = current.filter(p => !owned.has(p));
  const added = cumulativePermissions(zone, level);
  if (canApprove && zone.approve) added.push(zone.approve);
  return [...kept, ...added];
}

export function effectiveAccess(roles: { ref: RoleRef; permissions: string[] }[]): EffectiveAccessDto[] {
  const all = new Set(roles.flatMap(r => r.permissions));
  const result: EffectiveAccessDto[] = [];
  for (const zone of ZONES) {
    const state = zoneStateFor(zone, all);
    if (state.level === 'none' && !state.canApprove) continue;
    const owned = new Set([...zonePermissions(zone), ...(zone.approve ? [zone.approve] : [])]);
    const sources = roles.filter(r => r.permissions.some(p => owned.has(p))).map(r => r.ref);
    result.push({
      zoneKey: zone.key, label: zone.label, level: state.level, canApprove: state.canApprove,
      ...(zone.approveLabel ? { approveLabel: zone.approveLabel } : {}), sources,
    });
  }
  return result;
}

export function roleSummary(perms: string[]): string {
  const set = new Set(perms);
  return ZONES.filter(z => zoneStateFor(z, set).level !== 'none')
    .slice(0, 3)
    .map(z => z.label)
    .join(', ');
}
