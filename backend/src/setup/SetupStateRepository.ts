import { pool } from '../config/database';

export interface SetupStateRow {
  codeHash: string | null;
  steps: Record<string, 'done' | 'skipped'>;
  completedAt: Date | null;
}

const ADMIN_ROLE_HOLDER = `SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.name = 'admin'`;

export class SetupStateRepository {
  async get(): Promise<SetupStateRow> {
    const { rows } = await pool.query('SELECT code_hash, steps, completed_at FROM setup_state WHERE id = 1');
    if (!rows[0]) throw new Error('setup_state has no row');
    return { codeHash: rows[0].code_hash, steps: rows[0].steps ?? {}, completedAt: rows[0].completed_at };
  }

  /** True when a user holds the admin role, however the account was made (wizard, create-admin, migration) */
  async adminExists(): Promise<boolean> {
    const { rows } = await pool.query(
      `SELECT EXISTS (
         SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.name = 'admin'
       ) AS present`
    );
    return rows[0].present;
  }

  /** Replaces the code and clears the lock; does nothing once the install is complete. True when it was stored */
  async replaceCodeHash(hash: string): Promise<boolean> {
    const result = await pool.query(
      `UPDATE setup_state SET code_hash = $1, failed_attempts = 0, locked_until = NULL
       WHERE id = 1 AND completed_at IS NULL AND NOT EXISTS (${ADMIN_ROLE_HOLDER})`,
      [hash]
    );
    return (result.rowCount ?? 0) > 0;
  }

  /** Stores the hash only while there is none, so two instances starting together agree on one code */
  async setCodeHashIfMissing(hash: string): Promise<boolean> {
    const result = await pool.query(
      'UPDATE setup_state SET code_hash = $1 WHERE id = 1 AND completed_at IS NULL AND code_hash IS NULL',
      [hash]
    );
    return (result.rowCount ?? 0) > 0;
  }

  async setStep(step: string, state: 'done' | 'skipped'): Promise<void> {
    await pool.query(
      `UPDATE setup_state SET steps = steps || jsonb_build_object($1::text, $2::text) WHERE id = 1 AND completed_at IS NULL`,
      [step, state]
    );
  }

  async acknowledgeLegal(): Promise<void> {
    await pool.query(
      'UPDATE setup_state SET legal_acknowledged_at = COALESCE(legal_acknowledged_at, NOW()) WHERE id = 1 AND completed_at IS NULL'
    );
  }
}
