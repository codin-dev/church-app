import { PublicProjectDto } from '../types/projects';

/** How long one public project read is reused (a whole congregation may open it at once). */
export const PUBLIC_PROJECT_TTL_MS = 30 * 1000;
const MAX_ENTRIES = 500;

type Entry = { expiresAt: number; value: Promise<PublicProjectDto> };
const entries = new Map<string, Entry>();

/**
 * In-process cache of the public DTO per slug. Successful reads and "not found" answers are both
 * kept for at most 30 s (TTL only, no explicit invalidation); any other error is not cached.
 * Concurrent requests for the same slug share one load.
 */
export function cachedPublicProject(
  slug: string, load: () => Promise<PublicProjectDto>, now: () => number = Date.now
): Promise<PublicProjectDto> {
  const at = now();
  const hit = entries.get(slug);
  if (hit && hit.expiresAt > at) return hit.value;

  if (entries.size >= MAX_ENTRIES) {
    for (const [key, entry] of entries) if (entry.expiresAt <= at) entries.delete(key);
    if (entries.size >= MAX_ENTRIES) entries.clear();
  }
  const value = load();
  const entry: Entry = { expiresAt: at + PUBLIC_PROJECT_TTL_MS, value };
  entries.set(slug, entry);
  value.catch((error: { statusCode?: number }) => {
    if (error?.statusCode !== 404 && entries.get(slug) === entry) entries.delete(slug);
  });
  return value;
}

/** For tests. */
export function clearPublicProjectCache(): void {
  entries.clear();
}
