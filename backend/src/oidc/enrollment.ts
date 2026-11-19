import { randomBytes } from 'crypto';
import { promises as dns } from 'dns';
import { SettingsService } from '../services/SettingsService';
import { AppError, ConflictError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { isBlockedAddress, isIpLiteral } from './hubAddress';
import { OidcClientRepository } from './OidcClientRepository';
import { revokeOidcForClient } from './PgAdapter';
import { oidcIssuer } from './provider';

const logger = new Logger('SongsHubEnrollment');

export const INVALID_CODE = 'Codul de conectare nu este valid.';
export const HUB_UNREACHABLE = 'Biblioteca de cântări nu a putut fi contactată. Încearcă din nou.';
export const CODE_REFUSED = 'Biblioteca de cântări a refuzat codul. Cere un cod nou.';
export const ALREADY_CONNECTED = 'Biserica este deja conectată la o bibliotecă de cântări.';

const SECRET_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
const TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_HUB_NAME = 120;

type Env = Record<string, string | undefined>;

/** A local or http hub is allowed only outside production and only when SONGS_HUB_ALLOW_LOCAL=1 says so */
export function localHubsAllowed(env: Env = process.env): boolean {
  return env.NODE_ENV !== 'production' && env.SONGS_HUB_ALLOW_LOCAL === '1';
}

/** Reads `https://<host>/e/<secret>`; null for anything else */
export function parseEnrollmentCode(code: string, opts: { allowLocal?: boolean } = {}): { hubOrigin: string; secret: string } | null {
  let url: URL;
  try {
    url = new URL(String(code ?? '').trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && !(opts.allowLocal && url.protocol === 'http:')) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  const match = /^\/e\/([^/]+)$/.exec(url.pathname);
  if (!match || !SECRET_PATTERN.test(match[1])) return null;
  if (!opts.allowLocal && isIpLiteral(url.hostname) && isBlockedAddress(url.hostname)) return null;
  return { hubOrigin: url.origin, secret: match[1] };
}

export interface ConnectDeps {
  allowLocal?: boolean;
  timeoutMs?: number;
  lookup?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
  fetch?: typeof fetch;
  churchName?: () => Promise<string>;
  clients?: OidcClientRepository;
}

const defaultLookup = (hostname: string) => dns.lookup(hostname, { all: true, verbatim: true });

async function defaultChurchName(): Promise<string> {
  return (await new SettingsService().getSetting('church_name').catch(() => null)) ?? '';
}

/**
 * Refuses a hub whose name resolves to a private, loopback or otherwise internal address. A DNS-rebinding window
 * remains (fetch resolves the name again); accepted, as only an administrator can start this with a hub's code.
 */
async function assertPublicHost(hostname: string, lookup: NonNullable<ConnectDeps['lookup']>): Promise<void> {
  let addresses: Array<{ address: string }>;
  try {
    addresses = await lookup(hostname.replace(/^\[|\]$/g, ''));
  } catch {
    throw new AppError(502, HUB_UNREACHABLE);
  }
  if (addresses.length === 0 || addresses.some(({ address }) => isBlockedAddress(address))) {
    throw new ValidationError(INVALID_CODE);
  }
}

/** The body as text, or null when it is longer than the limit */
async function readLimited(res: Response, max: number): Promise<string | null> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function hubNameFrom(text: string | null): string {
  let body: unknown;
  try {
    body = text === null ? null : JSON.parse(text);
  } catch {
    body = null;
  }
  const name = typeof (body as { hub_name?: unknown })?.hub_name === 'string' ? (body as { hub_name: string }).hub_name.trim() : '';
  if (!name || name.length > MAX_HUB_NAME) throw new ValidationError(CODE_REFUSED);
  return name;
}

/** POSTs the enrollment request; returns the hub's name or throws the error the administrator sees */
async function enroll(hubOrigin: string, payload: Record<string, string>, deps: ConnectDeps): Promise<string> {
  const signal = AbortSignal.timeout(deps.timeoutMs ?? TIMEOUT_MS);
  let res: Response;
  let text: string | null;
  try {
    res = await (deps.fetch ?? fetch)(`${hubOrigin}/api/v1/enroll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal,
    });
    if (res.status !== 200) {
      await res.body?.cancel().catch(() => undefined);
      if (res.status >= 400 && res.status < 500) throw new ValidationError(CODE_REFUSED);
      throw new AppError(502, HUB_UNREACHABLE);
    }
    text = await readLimited(res, MAX_RESPONSE_BYTES);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(502, HUB_UNREACHABLE);
  }
  return hubNameFrom(text);
}

/** Connects the church to the songs hub that issued the code; the client exists only if the hub accepted it */
export async function connectHub(code: string, actorId: number, deps: ConnectDeps = {}): Promise<{ hubName: string; hubUrl: string }> {
  const allowLocal = deps.allowLocal ?? localHubsAllowed();
  const parsed = parseEnrollmentCode(code, { allowLocal });
  if (!parsed) throw new ValidationError(INVALID_CODE);
  const clients = deps.clients ?? new OidcClientRepository();
  if (await clients.hasActive()) throw new ConflictError(ALREADY_CONNECTED);
  const { hubOrigin, secret } = parsed;
  const hubHost = new URL(hubOrigin).hostname;
  if (!allowLocal) await assertPublicHost(hubHost, deps.lookup ?? defaultLookup);

  const clientId = `hub_${randomBytes(16).toString('base64url')}`;
  const clientSecret = randomBytes(32).toString('base64url');
  // Stored before the call: discovery answers only while a client exists, and the hub fetches it during the call
  try {
    await clients.insert({
      clientId, clientSecret, redirectUris: [`${hubOrigin}/auth/callback`], postLogoutRedirectUris: [],
      hubUrl: hubOrigin, hubName: hubHost, createdBy: actorId,
    });
  } catch (error) {
    // The partial unique index: another connection won the race
    if ((error as { code?: string }).code === '23505') throw new ConflictError(ALREADY_CONNECTED);
    throw error;
  }

  try {
    const churchName = await (deps.churchName ?? defaultChurchName)();
    const hubName = await enroll(hubOrigin, {
      code: secret, issuer: oidcIssuer(), client_id: clientId, client_secret: clientSecret, church_name: churchName,
    }, deps);
    await clients.updateHubName(clientId, hubName);
    logger.info('Songs hub connected', { actorId, hubOrigin });
    return { hubName, hubUrl: hubOrigin };
  } catch (error) {
    await clients.deleteById(clientId).then(() => revokeOidcForClient(clientId)).catch((cleanup) => {
      logger.error('Removing the client of a failed hub connection failed', cleanup as Error, { hubOrigin });
    });
    logger.warn('Connecting a songs hub failed', {
      actorId, hubOrigin, status: error instanceof AppError ? error.statusCode : 500,
    });
    throw error;
  }
}

/** Disconnects the active hub and ends every session and token it holds */
export async function disconnectHub(actorId: number, clients = new OidcClientRepository()): Promise<void> {
  const active = await clients.findActive();
  const clientId = await clients.disableActive();
  if (!clientId) return;
  await revokeOidcForClient(clientId);
  logger.info('Songs hub disconnected', { actorId, hubOrigin: active?.hubUrl });
}

export interface HubStatus {
  connected: boolean;
  hubName?: string;
  hubUrl?: string;
  connectedAt?: Date;
}

export async function hubStatus(clients = new OidcClientRepository()): Promise<HubStatus> {
  const active = await clients.findActive();
  if (!active) return { connected: false };
  return { connected: true, hubName: active.hubName, hubUrl: active.hubUrl, connectedAt: active.createdAt };
}

/** What the "Cântări" menu needs: the hub's login page for this church, or whether this user may connect a hub */
export type HubLink = { connected: true; url: string } | { connected: false; canConnect: boolean };

/** Never carries the client secret: only the hub's address and the public client id */
export async function hubLink(canConnect: boolean, clients = new OidcClientRepository()): Promise<HubLink> {
  const active = await clients.findActive();
  if (!active) return { connected: false, canConnect };
  const hub = active.hubUrl.replace(/\/+$/, '');
  return { connected: true, url: `${hub}/login?client=${encodeURIComponent(active.clientId)}` };
}
