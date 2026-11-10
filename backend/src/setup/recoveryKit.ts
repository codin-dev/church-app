import { createHash } from 'crypto';
import { appVersion } from '../config/version';
import type { VapidKeys } from '../services/vapidKeys';
import { formatSecretValue, secretNames } from './backupSecrets';

export interface RecoveryKit {
  fileName: string;
  content: string;
  /** sha256 of the sorted NAME=value secret lines: changes when any secret changes, not with the version or date */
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

const fingerprintOf = (lines: string[]): string => createHash('sha256').update(lines.join('\n')).digest('hex');

export function recoveryKitFingerprint(env: NodeJS.ProcessEnv, vapid: VapidKeys | null): string {
  return fingerprintOf(secretLines(env, vapid));
}

/** The recovery kit: every secret the app needs to read its own data on a new server, with plain Romanian instructions. */
export function buildRecoveryKit(env: NodeJS.ProcessEnv, vapid: VapidKeys | null, now: Date): RecoveryKit {
  const day = now.toISOString().slice(0, 10);
  const lines = secretLines(env, vapid);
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
    '#   2. Înainte de primul Deploy, puneți valorile de mai jos în variabilele aplicației',
    '#      (în Coolify: Environment Variables), cu aceleași nume.',
    '#   3. Porniți aplicația, apoi restaurați baza de date și fișierele din copia S3.',
    '#',
    '# --- Chei secrete ---',
    ...lines,
    '',
    '# --- Versiunea aplicației ---',
    `APP_VERSION=${formatSecretValue(appVersion(env))}`,
    '',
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
    fingerprint: fingerprintOf(lines),
  };
}
