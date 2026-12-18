import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

/**
 * Settings that a restore cannot regenerate: signing and encryption keys, the push key pair and the
 * credentials of the services the install talks to. .env.production is not readable by the app user,
 * so the values are read from the running process.
 */
const SECRET_KEYS = [
  'EMAIL_SETTINGS_ENCRYPTION_KEY', 'PUBLIC_CERTIFICATE_VERIFICATION_SECRET', 'DB_PASSWORD',
  'DB_USER', 'SMTP_USER', 'SMTP_PASSWORD', 'SMSO_API_KEY', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'REDIS_URL',
];
const SECRET_PREFIXES = ['JWT_', 'VAPID_'];

/** One record per line. The restore parser treats backslashes literally except before a quote. */
export function formatSecretValue(value: string): string {
  if (/[\r\n\0]/.test(value)) throw new Error('Valoarea nu poate fi salvată pe o singură linie.');
  if (/^[A-Za-z0-9_@%+=:,./-]*$/.test(value)) return value;
  return "'" + value.split("'").join("\\'") + "'";
}

export interface SecretsFile {
  path: string;
  remove: () => void;
}

/** The names of the secrets set (non-empty) in `source`, sorted */
export function secretNames(source: NodeJS.ProcessEnv): string[] {
  return Object.keys(source).filter(name =>
    source[name] && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) &&
    (SECRET_KEYS.includes(name) || SECRET_PREFIXES.some(prefix => name.startsWith(prefix)))
  ).sort();
}

/** Writes the secrets to a private (mode 600) file in a private folder; the caller removes it on every path */
export function writeSecretsFile(source: NodeJS.ProcessEnv): SecretsFile | null {
  const names = secretNames(source);
  if (names.length === 0) return null;
  const dir = mkdtempSync(join(tmpdir(), 'chapp-secrets-'));
  const path = join(dir, 'secrets.env');
  const remove = () => rmSync(dir, { recursive: true, force: true });
  try {
    writeFileSync(path, names.map(name => `${name}=${formatSecretValue(source[name]!)}`).join('\n') + '\n', { mode: 0o600 });
  } catch (error) {
    remove();
    throw error;
  }
  return { path, remove };
}
