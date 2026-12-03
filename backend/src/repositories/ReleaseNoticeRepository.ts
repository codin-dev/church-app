import { pool } from '../config/database';
import { appVersion } from '../config/version';
import { compareVersions, isReleaseVersion } from '../services/releaseNotice/versions';
import { Logger } from '../utils/logger';

export type ReleaseNoticeKind = 'update_available' | 'whats_new';

const logger = new Logger('ReleaseNotice');

export class ReleaseNoticeRepository {
  /** Writes a row when a release version differs from the newest one; local runs ('dev') are not recorded. */
  async recordRunningVersion(version: string): Promise<void> {
    if (!isReleaseVersion(version)) return;
    const { rows } = await pool.query(`SELECT version FROM app_version_history ORDER BY id DESC LIMIT 1`);
    const previous: string | null = rows[0]?.version ?? null;
    if (previous === version) return;
    await pool.query(
      `INSERT INTO app_version_history (version, previous_version) VALUES ($1, $2)`,
      [version, previous]
    );
  }

  /** The version the install came from, only when it was an upgrade (a lower release version). */
  async lastUpgrade(current: string): Promise<{ from: string | null }> {
    const { rows } = await pool.query(
      `SELECT previous_version FROM app_version_history WHERE version = $1 ORDER BY id DESC LIMIT 1`,
      [current]
    );
    const previous: string | null = rows[0]?.previous_version ?? null;
    const isUpgrade = previous !== null && isReleaseVersion(previous) && isReleaseVersion(current)
      && compareVersions(previous, current) < 0;
    return { from: isUpgrade ? previous : null };
  }

  async seen(userId: number): Promise<{ updateAvailable: string | null; whatsNew: string | null }> {
    const { rows } = await pool.query(
      `SELECT kind, version FROM release_notice_seen WHERE user_id = $1`,
      [userId]
    );
    const byKind = new Map<string, string>(rows.map(r => [r.kind, r.version]));
    return {
      updateAvailable: byKind.get('update_available') ?? null,
      whatsNew: byKind.get('whats_new') ?? null,
    };
  }

  async markSeen(userId: number, kind: ReleaseNoticeKind, version: string): Promise<void> {
    await pool.query(
      `INSERT INTO release_notice_seen (user_id, kind, version) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, kind) DO UPDATE SET version = EXCLUDED.version, seen_at = now()`,
      [userId, kind, version]
    );
  }
}

/** Called at startup. Logs and swallows every error: it must never stop the server. */
export async function recordRunningVersionOnStart(): Promise<void> {
  try {
    await new ReleaseNoticeRepository().recordRunningVersion(appVersion());
  } catch (error) {
    logger.warn(`The running version could not be recorded (${(error as Error).message})`);
  }
}
