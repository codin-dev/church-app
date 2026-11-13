import { decryptEmailPassword, encryptEmailPassword } from '../services/EmailSettingsService';

/**
 * Encryption at rest for keys of outside services (SMS provider, AI assistant), with the same key and
 * AES-256-GCM as the email password. A sealed value starts with PREFIX; a value an older version saved
 * in clear has none and is given back as it is, until sealStoredSecrets encrypts it at startup.
 */
const PREFIX = 'enc:v1:';

export function isSealed(value: string): boolean {
  return value.startsWith(PREFIX);
}

export function sealSecret(plain: string, key?: Buffer): string {
  if (!plain || isSealed(plain)) return plain;
  return PREFIX + (key ? encryptEmailPassword(plain, key) : encryptEmailPassword(plain));
}

export function openSecret(stored: string, key?: Buffer): string {
  if (!stored || !isSealed(stored)) return stored;
  const body = stored.slice(PREFIX.length);
  return key ? decryptEmailPassword(body, key) : decryptEmailPassword(body);
}
