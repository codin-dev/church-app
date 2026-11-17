import { generateKeyPairSync, randomBytes } from 'crypto';
import { AppKeysRepository } from '../repositories/AppKeysRepository';
import { Logger } from '../utils/logger';
import { decryptEmailPassword, encryptEmailPassword } from '../services/EmailSettingsService';

export interface OidcKeys {
  jwks: { keys: Array<JsonWebKey & { kid: string }> };
  cookieKeys: string[];
}

const SIGNING_NAME = 'oidc_signing_jwk';
const COOKIE_NAME = 'oidc_cookie_key';

const logger = new Logger('oidcKeys');
const repository = new AppKeysRepository();
let cached: OidcKeys | null = null;

/** Test-only: forget the keys held in memory so the next load reads the database again. */
export function resetOidcKeysCache(): void {
  cached = null;
}

async function readStored(): Promise<OidcKeys | null> {
  const stored = await repository.findByNames([SIGNING_NAME, COOKIE_NAME]);
  const signing = stored.get(SIGNING_NAME);
  const cookie = stored.get(COOKIE_NAME);
  if (!signing || !cookie) return null;
  return {
    jwks: { keys: [JSON.parse(decryptEmailPassword(signing)) as JsonWebKey & { kid: string }] },
    cookieKeys: [decryptEmailPassword(cookie)],
  };
}

function generateSigningJwk(): JsonWebKey & { kid: string } {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = privateKey.export({ format: 'jwk' });
  return { ...jwk, kid: randomBytes(16).toString('base64url'), alg: 'ES256', use: 'sig' };
}

/**
 * Loads the provider's signing key and cookie key, generating and storing them on first use
 * (the keys stored first win when two processes race). Both are stored encrypted.
 */
export async function loadOidcKeys(): Promise<OidcKeys> {
  if (cached) return cached;
  let keys = await readStored();
  if (!keys) {
    await repository.insertIfMissing([
      { name: SIGNING_NAME, value: encryptEmailPassword(JSON.stringify(generateSigningJwk())) },
      { name: COOKIE_NAME, value: encryptEmailPassword(randomBytes(32).toString('base64url')) },
    ]);
    keys = await readStored();
    if (!keys) throw new Error('The OIDC keys could not be stored');
    logger.info('Generated and stored new OIDC signing and cookie keys');
  }
  cached = keys;
  return keys;
}
