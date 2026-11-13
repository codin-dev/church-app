import { SMSProviderConfig, SMSSettings } from '../types/sms';
import { Logger } from '../utils/logger';
import { openSecret, sealSecret } from '../utils/secretBox';
import { SMS_SECRET_FIELDS } from './smsSecrets';

const logger = new Logger('SmsConfigSecrets');
type LooseConfig = Record<string, unknown>;

/** The provider config as stored: its secret fields encrypted. */
export function sealSmsConfig(config: SMSProviderConfig): SMSProviderConfig {
  const sealed: LooseConfig = { ...(config as LooseConfig) };
  for (const field of SMS_SECRET_FIELDS) {
    if (typeof sealed[field] === 'string') sealed[field] = sealSecret(sealed[field] as string);
  }
  return sealed as SMSProviderConfig;
}

/**
 * The row as the app uses it: secret fields in clear. A secret that cannot be opened (the encryption key
 * changed) reads as empty, so Settings shows it as not set and the administrator types it again.
 */
export function openSmsRow<T extends SMSSettings | undefined>(row: T): T {
  if (!row || !row.config) return row;
  const config: LooseConfig = { ...(row.config as LooseConfig) };
  for (const field of SMS_SECRET_FIELDS) {
    if (typeof config[field] !== 'string') continue;
    try {
      config[field] = openSecret(config[field] as string);
    } catch {
      logger.warn(`The saved SMS ${field} of ${row.provider} cannot be decrypted; enter it again in Settings`);
      config[field] = '';
    }
  }
  return { ...row, config: config as SMSProviderConfig };
}
