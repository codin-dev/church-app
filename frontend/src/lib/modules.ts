/** Parts of the application a church can switch off. Keep in sync with backend/src/modules/modules.ts. */
export const MODULE_KEYS = ['baptism_requests', 'projects', 'schedules', 'songs', 'inventory', 'committees', 'agenda'] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];

export const MODULE_DISABLED_MESSAGE = 'Acest modul nu este activ. Administratorul îl poate porni din Setări.';

export const MODULE_LABELS: Record<ModuleKey, { title: string; description: string }> = {
  baptism_requests: { title: 'Cereri de botez', description: 'Formularul public și lista cererilor primite.' },
  projects: { title: 'Proiecte', description: 'Proiectele bisericii, contribuțiile și paginile publice ale proiectelor.' },
  schedules: { title: 'Programări', description: 'Programările slujitorilor pe date și servicii.' },
  songs: { title: 'Cântări', description: 'Biblioteca de cântări, listele pentru serviciu, trupele și programările lor.' },
  inventory: { title: 'Inventar', description: 'Obiectele bisericii.' },
  committees: { title: 'Comitete', description: 'Comitetele și membrii lor.' },
  agenda: { title: 'Agenda', description: 'Calendarul întâlnirilor și vizitelor conducerii, cu mementouri și legătură cu calendarul telefonului.' },
};

/** Path prefixes (pages, not API) of each module, public pages included. */
const MODULE_PATHS: Record<ModuleKey, readonly string[]> = {
  baptism_requests: ['/dashboard/baptism-requests', '/baptism-request'],
  projects: ['/dashboard/projects', '/proiecte'],
  schedules: ['/dashboard/schedules'],
  songs: ['/dashboard/songs', '/dashboard/cantari', '/dashboard/service-playlist'],
  inventory: ['/dashboard/inventory'],
  committees: ['/dashboard/committees', '/dashboard/settings/committee-roles'],
  agenda: ['/dashboard/agenda'],
};

/** The module a page belongs to, or null for pages that are always on (settings, profile, members...). */
export function moduleForPath(pathname: string): ModuleKey | null {
  for (const key of MODULE_KEYS) {
    if (MODULE_PATHS[key].some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`))) return key;
  }
  return null;
}

export function isModuleKey(value: unknown): value is ModuleKey {
  return typeof value === 'string' && (MODULE_KEYS as readonly string[]).includes(value);
}

/** Reads the stored list of switched-off modules; anything malformed means nothing is off. */
export function parseDisabledModules(value: unknown): ModuleKey[] {
  return Array.isArray(value) ? value.filter(isModuleKey) : [];
}
