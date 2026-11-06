import { SMSProviderConfig, SMSSettings } from '../types/sms';

/** Fields of a provider config whose value is never sent to a browser. */
export const SMS_SECRET_FIELDS = ['authToken', 'apiKey'] as const;

type LooseConfig = Record<string, unknown>;

/** A provider as the API returns it: secrets removed, `<field>_set` booleans in their place. */
export function redactSmsSettings(row: SMSSettings): Omit<SMSSettings, 'config'> & { config: LooseConfig } {
  const config: LooseConfig = {};
  for (const [key, value] of Object.entries(row.config as LooseConfig)) {
    if (!(SMS_SECRET_FIELDS as readonly string[]).includes(key)) config[key] = value;
  }
  for (const field of SMS_SECRET_FIELDS) {
    if (field in (row.config as LooseConfig)) config[`${field}_set`] = Boolean((row.config as LooseConfig)[field]);
  }
  return { ...row, config };
}

/**
 * The config to store or test: a blank or missing secret keeps the saved value, a new one is trimmed and replaces it.
 * The `<field>_set` flags the browser may send back are dropped.
 */
export function mergeSmsSecrets(saved: SMSProviderConfig | null | undefined, incoming: SMSProviderConfig): SMSProviderConfig {
  const merged: LooseConfig = { ...(incoming as LooseConfig) };
  for (const key of Object.keys(merged)) if (key.endsWith('_set')) delete merged[key];
  for (const field of SMS_SECRET_FIELDS) {
    const value = merged[field];
    const fresh = typeof value === 'string' ? value.trim() : '';
    const kept = saved ? (saved as LooseConfig)[field] : undefined;
    if (fresh) merged[field] = fresh;
    else if (kept !== undefined) merged[field] = kept;
    else delete merged[field];
  }
  return merged as SMSProviderConfig;
}
