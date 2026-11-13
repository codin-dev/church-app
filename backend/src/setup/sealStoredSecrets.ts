import { pool } from '../config/database';
import { SECRET_SETTING_KEYS } from '../services/settingsKeys';
import { SMS_SECRET_FIELDS } from '../services/smsSecrets';
import { isSealed, sealSecret } from '../utils/secretBox';
import { Logger } from '../utils/logger';

const logger = new Logger('SealStoredSecrets');

/**
 * Encrypts the SMS provider and AI assistant keys that versions before encryption at rest saved in clear.
 * Runs at every start; values already encrypted are left alone, so after the first run it changes nothing.
 */
export async function sealStoredSecrets(): Promise<void> {
  let sealed = 0;

  const settings = await pool.query<{ setting_key: string; setting_value: string }>(
    'SELECT setting_key, setting_value FROM church_settings WHERE setting_key = ANY($1)',
    [[...SECRET_SETTING_KEYS]]
  );
  for (const row of settings.rows) {
    if (!row.setting_value || isSealed(row.setting_value)) continue;
    await pool.query('UPDATE church_settings SET setting_value = $1 WHERE setting_key = $2 AND setting_value = $3',
      [sealSecret(row.setting_value), row.setting_key, row.setting_value]);
    sealed++;
  }

  const providers = await pool.query<{ id: number; config: Record<string, unknown> }>('SELECT id, config FROM sms_settings');
  for (const row of providers.rows) {
    const config = { ...row.config };
    let changed = false;
    for (const field of SMS_SECRET_FIELDS) {
      const value = config[field];
      if (typeof value === 'string' && value && !isSealed(value)) {
        config[field] = sealSecret(value);
        changed = true;
      }
    }
    if (!changed) continue;
    await pool.query('UPDATE sms_settings SET config = $1 WHERE id = $2 AND config = $3',
      [JSON.stringify(config), row.id, JSON.stringify(row.config)]);
    sealed++;
  }

  if (sealed > 0) logger.info(`Encrypted ${sealed} saved key(s) of the SMS provider or the AI assistant`);
}
