/** Parts of the application a church can switch off. Settings, authentication and shared routes are never in this list. */
export const MODULE_KEYS = ['baptism_requests', 'projects', 'schedules', 'songs', 'inventory', 'committees', 'agenda'] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];

export function isModuleKey(value: unknown): value is ModuleKey {
  return typeof value === 'string' && (MODULE_KEYS as readonly string[]).includes(value);
}

/**
 * API path prefixes (after the API prefix) that belong to each module, public ones included.
 * Singing groups and their schedules are part of `songs`. The songs themselves live in the songs hub; the hub link
 * (`/songs-hub/link`) belongs to `songs` too, but checks the module itself and answers 404 (not this gate's 403) when
 * it is off, so it is not listed here.
 */
export const MODULE_ROUTE_PREFIXES: Record<ModuleKey, readonly string[]> = {
  baptism_requests: ['/baptism-requests'],
  projects: ['/projects', '/member-projects', '/public/projects'],
  schedules: ['/schedules'],
  songs: ['/singing-groups'],
  inventory: ['/inventory'],
  committees: ['/committees'],
  agenda: ['/agenda'],
};

/** Keeps only known module keys, so a stale or hand-edited value can never switch off something else. */
export function knownModules(values: readonly string[]): ModuleKey[] {
  return values.filter(isModuleKey);
}

type OpenRoute = { methods: readonly string[]; pattern: RegExp };

/**
 * Exact routes under a module prefix that stay open when the module is off, because other modules use them.
 * Member unavailability is shared data (the singing schedules read it); authentication and permissions still apply.
 * Method and shape must both match, so `/schedules/:id` with an id of "unavailabilities" stays gated.
 */
export const MODULE_OPEN_ROUTES: Partial<Record<ModuleKey, readonly OpenRoute[]>> = {
  schedules: [
    { methods: ['GET', 'POST'], pattern: /^\/unavailabilities\/?$/ },
    { methods: ['DELETE'], pattern: /^\/unavailabilities\/[^/]+\/[^/]+\/?$/ },
  ],
};

export function isOpenRoute(key: ModuleKey, method: string, path: string): boolean {
  return (MODULE_OPEN_ROUTES[key] ?? []).some(route => route.methods.includes(method.toUpperCase()) && route.pattern.test(path));
}
