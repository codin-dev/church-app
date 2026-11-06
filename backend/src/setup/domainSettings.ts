import { pool } from '../config/database';
import { setSavedDomain } from '../config/publicUrl';
import { SettingsService } from '../services/SettingsService';
import { PENDING_PROXY_KEY } from '../services/settingsKeys';

export const PUBLIC_DOMAIN_KEY = 'public_domain';

/** Saves the domain and (optionally) deletes the pending proxy record in one transaction: both or neither */
export async function saveDomain(host: string, clearPending = false): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO church_settings (setting_key, setting_value) VALUES ($1, $2)
       ON CONFLICT (setting_key) DO UPDATE SET setting_value = $2, updated_at = CURRENT_TIMESTAMP`,
      [PUBLIC_DOMAIN_KEY, host]
    );
    if (clearPending) await client.query('DELETE FROM church_settings WHERE setting_key = $1', [PENDING_PROXY_KEY]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  new SettingsService().invalidateCache();
  setSavedDomain(host);
}

export async function readSavedDomain(): Promise<string | null> {
  const result = await pool.query('SELECT setting_value FROM church_settings WHERE setting_key = $1', [PUBLIC_DOMAIN_KEY]);
  return result.rows[0]?.setting_value ?? null;
}

/** Removes the saved domain and any pending proxy record in one transaction: both or neither */
export async function deleteDomain(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM church_settings WHERE setting_key = ANY($1)', [[PUBLIC_DOMAIN_KEY, PENDING_PROXY_KEY]]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  new SettingsService().invalidateCache();
  setSavedDomain(null);
}
