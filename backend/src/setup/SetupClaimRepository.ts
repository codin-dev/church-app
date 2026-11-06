import { PoolClient } from 'pg';
import { inTransaction } from '../access/transaction';

export const MAX_FAILED_ATTEMPTS = 10;
export const LOCK_MINUTES = 15;

export type CodeCheck = 'ok' | 'wrong' | 'locked' | 'closed';

export interface NewAdmin {
  email: string;
  passwordHash: string;
}

export type ClaimOutcome = CodeCheck | 'email_taken' | 'created';

interface LockedState {
  codeHash: string | null;
  lockedUntil: Date | null;
  failedAttempts: number;
  completedAt: Date | null;
  steps: Record<string, string>;
}

/** The setup row is locked (FOR UPDATE) for the whole transaction, so attempts and the one claim are serialized */
async function lockState(client: PoolClient): Promise<LockedState> {
  const { rows } = await client.query(
    'SELECT code_hash, locked_until, failed_attempts, completed_at, steps FROM setup_state WHERE id = 1 FOR UPDATE'
  );
  if (!rows[0]) throw new Error('setup_state has no row');
  return {
    codeHash: rows[0].code_hash, lockedUntil: rows[0].locked_until, failedAttempts: rows[0].failed_attempts,
    completedAt: rows[0].completed_at, steps: rows[0].steps ?? {},
  };
}

async function adminExists(client: PoolClient): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.name = 'admin') AS present`
  );
  return rows[0].present;
}

/** Counts one wrong attempt; the tenth sets the lock and starts the count again for after it */
async function recordFailure(client: PoolClient, state: LockedState): Promise<void> {
  const attempts = state.failedAttempts + 1;
  if (attempts >= MAX_FAILED_ATTEMPTS) {
    await client.query(
      `UPDATE setup_state SET failed_attempts = 0, locked_until = NOW() + make_interval(mins => $1) WHERE id = 1`,
      [LOCK_MINUTES]
    );
  } else {
    await client.query('UPDATE setup_state SET failed_attempts = $1 WHERE id = 1', [attempts]);
  }
}

/** Looks at the lock first, so a locked answer never depends on whether the code was right */
async function check(client: PoolClient, state: LockedState, matches: (hash: string | null) => boolean): Promise<CodeCheck> {
  if (state.completedAt !== null || await adminExists(client)) return 'closed';
  if (state.lockedUntil !== null && state.lockedUntil.getTime() > Date.now()) return 'locked';
  if (!matches(state.codeHash) || state.codeHash === null) {
    await recordFailure(client, state);
    return 'wrong';
  }
  return 'ok';
}

export class SetupClaimRepository {
  /** Checks a code without using it; a wrong one counts toward the lock */
  verifyCode(matches: (hash: string | null) => boolean): Promise<CodeCheck> {
    return inTransaction(async client => check(client, await lockState(client), matches));
  }

  /** Checks the code, then makes the first admin and consumes the code, all or nothing */
  claim(matches: (hash: string | null) => boolean, admin: NewAdmin): Promise<ClaimOutcome> {
    return inTransaction(async client => {
      const state = await lockState(client);
      const verdict = await check(client, state, matches);
      if (verdict !== 'ok') return verdict;

      const taken = await client.query('SELECT 1 FROM users WHERE LOWER(email) = LOWER($1)', [admin.email]);
      if (taken.rows.length > 0) return 'email_taken';

      // Same shape as backend/scripts/create-admin.ts; GDPR consent columns are left at their defaults, as there
      const user = await client.query(
        'INSERT INTO users (email, password, is_active) VALUES ($1, $2, true) RETURNING id',
        [admin.email, admin.passwordHash]
      );
      const role = await client.query(`SELECT id, display_name FROM roles WHERE name = 'admin'`);
      if (!role.rows[0]) throw new Error('Admin role not found. Run migrations first!');
      await client.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [user.rows[0].id, role.rows[0].id]);
      await client.query(
        `INSERT INTO access_audit_log (actor_user_id, action, target_user_id, target_role_id, details)
         VALUES (NULL, 'role_assigned', $1, $2, $3)`,
        [user.rows[0].id, role.rows[0].id,
          JSON.stringify({ roleName: role.rows[0].display_name, automatic: true, reason: 'first_admin_setup' })]
      );
      await client.query(
        `UPDATE setup_state SET code_hash = NULL, failed_attempts = 0, locked_until = NULL,
                steps = steps || '{"admin":"done"}'::jsonb WHERE id = 1`
      );
      return 'created';
    });
  }
}
