import { pool } from '../config/database';
import { hasPermission } from '../access/checks';
import { ZONES } from '../access/zones';
import { UserRepository } from '../repositories/UserRepository';

const songsZone = ZONES.find((z) => z.key === 'songs');
if (!songsZone) throw new Error('The songs zone is missing from ZONES');

/** Every permission of the songs zone, read from the zone definition. */
export const SONGS_PERMISSIONS: readonly string[] = [
  ...(songsZone.levels.view ?? []),
  ...(songsZone.levels.edit ?? []),
  ...(songsZone.levels.full ?? []),
];

// Type aliases, not interfaces: oidc-provider's Account and AccountClaims need the implicit index signature
export type OidcClaims = {
  sub: string;
  name: string;
  songs: string[];
};

export type OidcAccount = {
  accountId: string;
  claims(): Promise<OidcClaims>;
};

export interface AccountDeps {
  getAccessState(userId: number): Promise<{ isActive: boolean; sessionsRevokedAt: Date | null } | null>;
  getUserRolesAndPermissions(userId: number): Promise<{ roles: string[]; permissions: string[] }>;
  getMemberName(userId: number): Promise<string | null>;
}

export function createFindOidcAccount(deps: AccountDeps) {
  return async function findOidcAccount(sub: string, issuedAtSeconds?: number): Promise<OidcAccount | undefined> {
    if (!/^\d+$/.test(sub)) return undefined;
    const userId = Number(sub);
    if (!Number.isSafeInteger(userId)) return undefined;

    const state = await deps.getAccessState(userId);
    if (!state || !state.isActive) return undefined;
    if (
      issuedAtSeconds !== undefined &&
      state.sessionsRevokedAt &&
      state.sessionsRevokedAt.getTime() > issuedAtSeconds * 1000
    ) {
      return undefined;
    }

    return {
      accountId: sub,
      async claims() {
        const [access, memberName] = await Promise.all([
          deps.getUserRolesAndPermissions(userId),
          deps.getMemberName(userId),
        ]);
        // Same rule as authorize(): the admin role passes every permission check.
        const songs = SONGS_PERMISSIONS.filter((p) => hasPermission(access, p));
        return { sub, name: memberName?.trim() || `Utilizator ${userId}`, songs };
      },
    };
  };
}

const userRepository = new UserRepository();

async function getMemberName(userId: number): Promise<string | null> {
  const { rows } = await pool.query(
    `SELECT m.full_name FROM users u LEFT JOIN members m ON u.member_id = m.id WHERE u.id = $1`,
    [userId]
  );
  return rows[0]?.full_name ?? null;
}

/** Reads the live user state on every call (no cache), so a deactivation takes effect at the next refresh. */
export const findOidcAccount = createFindOidcAccount({
  getAccessState: (id) => userRepository.getAccessState(id),
  getUserRolesAndPermissions: (id) => userRepository.getUserRolesAndPermissions(id),
  getMemberName,
});
