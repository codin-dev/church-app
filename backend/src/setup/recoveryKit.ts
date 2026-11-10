import { createHash } from 'crypto';
import { appVersion } from '../config/version';
import type { VapidKeys } from '../services/vapidKeys';
import { formatSecretValue, secretNames } from './backupSecrets';

export interface RecoveryKit {
  fileName: string;
  content: string;
  /** sha256 of the sorted NAME=value secret lines and WEBAUTHN_RP_ID when set: changes with them, not with the version or date */
  fingerprint: string;
}

/**
 * The secret lines: the names the app's own backup keeps (backupSecrets.ts), with the VAPID pair taken from the
 * keys the app loaded (env or database), never from VAPID_* in the environment. Sorted.
 */
function secretLines(env: NodeJS.ProcessEnv, vapid: VapidKeys | null): string[] {
  const values = new Map<string, string>();
  for (const name of secretNames(env)) if (!name.startsWith('VAPID_')) values.set(name, env[name]!);
  if (vapid) {
    values.set('VAPID_PUBLIC_KEY', vapid.publicKey);
    values.set('VAPID_PRIVATE_KEY', vapid.privateKey);
  }
  return [...values.keys()].sort().map(name => `${name}=${formatSecretValue(values.get(name)!)}`);
}

/**
 * The Coolify magic variable that holds each secret (deploy/compose.coolify.yml, checked by recoveryKit.test.ts).
 * Every other line of the kit keeps its own name on Coolify.
 */
export const COOLIFY_VARIABLES: Readonly<Record<string, string>> = {
  DB_PASSWORD: 'SERVICE_PASSWORD_64_DBPASSWORD',
  JWT_SECRET: 'SERVICE_HEX_64_JWTSECRET',
  JWT_REFRESH_SECRET: 'SERVICE_HEX_64_JWTREFRESH',
  EMAIL_SETTINGS_ENCRYPTION_KEY: 'SERVICE_HEX_64_EMAILKEY',
  PUBLIC_CERTIFICATE_VERIFICATION_SECRET: 'SERVICE_HEX_64_CERTSECRET',
};

/** A comment line above each mapped secret: the NAME=value lines stay exactly as restore-secrets.sh reads them */
function withCoolifyNames(lines: string[]): string[] {
  return lines.flatMap(line => {
    const coolify = COOLIFY_VARIABLES[line.slice(0, line.indexOf('='))];
    return coolify ? [`# În Coolify: ${coolify}`, line] : [line];
  });
}

/**
 * Settings that are not secret but are lost with the server: WEBAUTHN_RP_ID (the passkey name, set by hand after a
 * migration) when it is set. It keeps its name on Coolify; the comment says so, like the mapped secrets.
 */
function settingLines(env: NodeJS.ProcessEnv): string[] {
  const rpId = env.WEBAUTHN_RP_ID?.trim();
  return rpId ? ['# În Coolify: WEBAUTHN_RP_ID', `WEBAUTHN_RP_ID=${formatSecretValue(rpId)}`] : [];
}

/** Over the secret lines and the setting lines: unchanged for an install without WEBAUTHN_RP_ID */
const fingerprintOf = (lines: string[], settings: string[]): string =>
  createHash('sha256').update([...lines, ...settings].join('\n')).digest('hex');

export function recoveryKitFingerprint(env: NodeJS.ProcessEnv, vapid: VapidKeys | null): string {
  return fingerprintOf(secretLines(env, vapid), settingLines(env));
}

/** The recovery kit: every secret the app needs to read its own data on a new server, with plain Romanian instructions. */
export function buildRecoveryKit(env: NodeJS.ProcessEnv, vapid: VapidKeys | null, now: Date): RecoveryKit {
  const day = now.toISOString().slice(0, 10);
  const lines = secretLines(env, vapid);
  const settings = settingLines(env);
  const content = [
    '# KIT DE RECUPERARE',
    `# Data: ${day}`,
    '#',
    '# Acest fișier conține cheile secrete ale aplicației. Fără ele, copiile de siguranță',
    '# (baza de date și fișierele) nu pot fi folosite pe un server nou.',
    '#',
    '# Unde îl păstrați:',
    '#   - într-un manager de parole;',
    '#   - tipărit pe hârtie, într-un loc sigur.',
    '# Nu îl păstrați niciodată pe server. Nu îl trimiteți pe email sau pe chat.',
    '#',
    '# Cum îl folosiți dacă serverul se pierde:',
    '#   1. Pregătiți un server nou și instalați aplicația ca prima dată.',
    '#   2. Înainte de primul Deploy, puneți valorile de mai jos în variabilele aplicației.',
    '#      În Coolify, la Environment Variables: fiecare valoare care are deasupra',
    '#      „În Coolify: …” merge în variabila scrisă acolo. Celelalte (de exemplu',
    '#      VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY și APP_VERSION) au în Coolify același nume.',
    '#      Dacă o valoare este între ghilimele simple (\'...\'), copiați doar ce este',
    '#      între ele, fără ghilimele.',
    '#   3. Porniți aplicația, apoi restaurați baza de date și fișierele din copia S3.',
    '#',
    '# --- Chei secrete ---',
    ...withCoolifyNames(lines),
    '',
    '# --- Versiunea aplicației ---',
    `APP_VERSION=${formatSecretValue(appVersion(env))}`,
    '',
    ...(settings.length ? ['# --- Numele cheilor de acces (passkey) ---', ...settings, ''] : []),
    '# --- Date S3 (completați de mână) ---',
    '# Furnizor:',
    '# Adresă (endpoint):',
    '# Bucket:',
    '# Regiune:',
    '# Cheie de acces (access key):',
    '# Cheie secretă (secret key):',
    '',
  ].join('\n');
  return {
    fileName: `kit-recuperare-${day}.txt`,
    content,
    fingerprint: fingerprintOf(lines, settings),
  };
}
