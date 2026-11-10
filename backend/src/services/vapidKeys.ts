import webpush from 'web-push';
import { AppKeysRepository } from '../repositories/AppKeysRepository';
import { Logger } from '../utils/logger';
import { decryptEmailPassword, encryptEmailPassword } from './EmailSettingsService';

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

const PUBLIC_NAME = 'vapid_public';
const PRIVATE_NAME = 'vapid_private';

const logger = new Logger('vapidKeys');
const repository = new AppKeysRepository();
let cached: VapidKeys | null = null;

/** The keys found by the last successful `loadVapidKeys()`; null while push is off. */
export function currentVapidKeys(): VapidKeys | null {
  return cached;
}

async function readStored(): Promise<VapidKeys | null> {
  const stored = await repository.findByNames([PUBLIC_NAME, PRIVATE_NAME]);
  const publicKey = stored.get(PUBLIC_NAME);
  const privateValue = stored.get(PRIVATE_NAME);
  if (!publicKey || !privateValue) return null;
  return { publicKey, privateKey: decryptEmailPassword(privateValue) };
}

/**
 * Picks the VAPID pair: both env values win; otherwise the stored pair; otherwise a new pair is
 * generated and stored (the pair stored first wins when two processes race).
 */
export async function loadVapidKeys(
  env: NodeJS.ProcessEnv = process.env
): Promise<VapidKeys & { source: 'env' | 'database' }> {
  const envPublic = env.VAPID_PUBLIC_KEY || '';
  const envPrivate = env.VAPID_PRIVATE_KEY || '';
  if (envPublic && envPrivate) {
    cached = { publicKey: envPublic, privateKey: envPrivate };
    return { ...cached, source: 'env' };
  }
  if (envPublic || envPrivate) {
    logger.warn('Only one of VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY is set; ignoring both and using the stored pair');
  }

  let keys = await readStored();
  if (!keys) {
    const generated = webpush.generateVAPIDKeys();
    await repository.insertIfMissing([
      { name: PUBLIC_NAME, value: generated.publicKey },
      { name: PRIVATE_NAME, value: encryptEmailPassword(generated.privateKey) },
    ]);
    keys = await readStored();
    if (!keys) throw new Error('The VAPID keys could not be stored');
    logger.info('Generated and stored a new VAPID key pair');
  }
  cached = keys;
  return { ...keys, source: 'database' };
}
