import { UserRepository } from '../repositories/UserRepository';

export interface LiveAccess {
  roles: string[];
  permissions: string[];
  isActive: boolean;
  sessionsRevokedAt: Date | null;
}

export const ACCESS_CACHE_TTL_MS = 30_000;

const userRepository = new UserRepository();
const cache = new Map<number, { value: LiveAccess; expiresAt: number }>();
// Bumped on every invalidation, so a read that started before it is not cached afterwards.
let globalGeneration = 0;
const userGeneration = new Map<number, number>();
const generationOf = (userId: number) => `${globalGeneration}:${userGeneration.get(userId) ?? 0}`;

/**
 * Current roles, permissions and account state, read from the database with a short cache,
 * so role changes and deactivations apply without logging in again.
 * Takes the token claims (not just the id) so tests can stub it in one line. Returns null for a missing user.
 */
export async function loadLiveAccess(claims: { userId: number; roles: string[]; permissions: string[] }): Promise<LiveAccess | null> {
  const hit = cache.get(claims.userId);
  if (hit && hit.expiresAt > Date.now()) return hit.value;

  const generation = generationOf(claims.userId);
  const state = await userRepository.getAccessState(claims.userId);
  if (!state) {
    cache.delete(claims.userId);
    return null;
  }
  const { roles, permissions } = await userRepository.getUserRolesAndPermissions(claims.userId);
  const value: LiveAccess = { roles, permissions, isActive: state.isActive, sessionsRevokedAt: state.sessionsRevokedAt };
  if (generationOf(claims.userId) === generation) {
    cache.set(claims.userId, { value, expiresAt: Date.now() + ACCESS_CACHE_TTL_MS });
  }
  return value;
}

/** Drops one user's cached access, or everyone's when called without an id (role permission changes). */
export function invalidateAccess(userId?: number): void {
  if (userId === undefined) {
    globalGeneration++;
    cache.clear();
  } else {
    userGeneration.set(userId, (userGeneration.get(userId) ?? 0) + 1);
    cache.delete(userId);
  }
}
