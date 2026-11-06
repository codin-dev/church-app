import { Resolver } from 'dns/promises';
import { pool } from '../config/database';
import { PUBLIC_DOMAIN_KEY, deleteDomain, readSavedDomain, saveDomain } from './domainSettings';
import { acquireDomainLock } from './domainLock';
import { config } from '../config/env';
import { setSavedDomain } from '../config/publicUrl';
import { AppError, ConflictError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { INSTANCE_ID } from './instance';
import { CaddyAdmin, buildBaseCaddyConfig, buildCaddyConfig, servesDomain } from './caddyAdmin';
import { isPublicIPv4 } from './addressGuard';
import { certificateReady as defaultCertificateReady } from './healthProbe';
import { parsePublicHostname } from './hostname';
import { clearPending, readPending, restoreProxy, storePending } from './proxyRecovery';

const logger = new Logger('DomainService');

export const DNS_MISMATCH_MESSAGE = 'Domeniul nu duce încă la acest server. Verificați înregistrarea DNS și încercați din nou peste câteva minute.';
export const PROXY_FAILED_MESSAGE = 'Nu am putut porni conexiunea sigură (HTTPS). Setările anterioare au fost păstrate; încercați din nou mai târziu.';
export const RESTORE_FAILED_MESSAGE = 'Conexiunea sigură nu a putut fi pornită, iar configurarea anterioară nu a putut fi restaurată. Este posibil ca serverul să răspundă acum pe noul domeniu sau fără HTTPS. Cereți administratorului serverului să verifice proxy-ul (Caddy) înainte de a continua.';
export const BUSY_MESSAGE = 'O configurare a domeniului este deja în curs. Așteptați să se termine și încercați din nou.';
export const PRIVATE_ADDRESS_MESSAGE = 'Domeniul duce la o adresă internă sau rezervată, nu la un server public. Verificați înregistrarea DNS.';
const DNS_FAILED_MESSAGE = 'Nu am putut verifica domeniul acum. Încercați din nou peste câteva minute.';
const NO_ANSWER_CODES = new Set(['ENOTFOUND', 'ENODATA']);

export interface DomainCheck {
  resolves: string[];
  matchesServer: boolean | null;
}

export interface DomainApplyResult {
  proxy: 'applied' | 'not_configured';
  certificate: boolean;
  url: string;
}

export const CLEAR_FAILED_MESSAGE = 'Nu am putut scoate domeniul. Domeniul și configurarea serverului web au rămas neschimbate; încercați din nou.';

export interface DomainDeps {
  resolve4: (host: string) => Promise<string[]>;
  caddyAdminUrl: string;
  serverIp: string;
  /** True once https://<host>/health answers as this server, over a certificate that validates. Gets the time left */
  certificateReady: (host: string, timeoutMs: number) => Promise<boolean>;
  /** The instance id the certificate check expects from /health. Another process (a command run on the server) passes the running server's id */
  expectedInstanceId: string;
  fetchImpl: typeof fetch;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  certificateWaitMs: number;
  pollIntervalMs: number;
}

const defaults = (): DomainDeps => ({
  resolve4: host => new Resolver({ timeout: 4000, tries: 2 }).resolve4(host),
  caddyAdminUrl: config.proxy.caddyAdminUrl,
  serverIp: config.proxy.serverPublicIp,
  certificateReady: defaultCertificateReady,
  expectedInstanceId: INSTANCE_ID,
  fetchImpl: fetch,
  now: Date.now,
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
  certificateWaitMs: 90000,
  pollIntervalMs: 3000,
});

/** At startup: the saved domain becomes the address of the install (FRONTEND_URL still wins where set) */
export async function loadSavedDomain(proxyAdminUrl: string = config.proxy.caddyAdminUrl): Promise<string | null> {
  // Without the bundled proxy the address is set where the proxy is (Coolify): PUBLIC_URL stays, a saved domain is ignored
  if (!proxyAdminUrl) {
    const saved = await pool.query('SELECT 1 FROM church_settings WHERE setting_key = $1 AND setting_value <> $2', [PUBLIC_DOMAIN_KEY, '']);
    if (saved.rowCount) logger.warn('A public_domain is saved but CADDY_ADMIN_URL is not set (proxy managed elsewhere): it is ignored and PUBLIC_URL stays the address');
    setSavedDomain(null);
    return null;
  }
  const result = await pool.query('SELECT setting_value FROM church_settings WHERE setting_key = $1', [PUBLIC_DOMAIN_KEY]);
  let host: string | null = null;
  try {
    host = result.rows[0]?.setting_value ? parsePublicHostname(result.rows[0].setting_value) : null;
  } catch {
    logger.warn('The saved public domain is not a valid hostname and is ignored');
  }
  setSavedDomain(host);
  return host;
}

export class DomainService {
  private readonly deps: DomainDeps;

  constructor(deps: Partial<DomainDeps> = {}) {
    this.deps = { ...defaults(), ...deps };
    if (!deps.certificateReady) {
      const { expectedInstanceId, fetchImpl } = this.deps;
      this.deps.certificateReady = (host, timeoutMs) => defaultCertificateReady(host, timeoutMs, expectedInstanceId, fetchImpl);
    }
  }

  async check(domain: unknown): Promise<DomainCheck> {
    const host = parsePublicHostname(domain); // before any network call
    let resolves: string[] = [];
    try {
      resolves = await this.deps.resolve4(host);
    } catch (error) {
      if (!NO_ANSWER_CODES.has((error as NodeJS.ErrnoException).code ?? '')) throw new AppError(502, DNS_FAILED_MESSAGE);
    }
    if (resolves.some(address => !isPublicIPv4(address))) throw new ValidationError(PRIVATE_ADDRESS_MESSAGE);
    const serverIp = this.deps.serverIp;
    return { resolves, matchesServer: serverIp ? resolves.includes(serverIp) : null };
  }

  async apply(domain: unknown): Promise<DomainApplyResult> {
    const host = parsePublicHostname(domain);
    // The lock is in the database: the server and the manage.sh domain command are different processes
    const lock = await acquireDomainLock();
    if (!lock) throw new ConflictError(BUSY_MESSAGE);
    try {
      return await this.applyOnce(host);
    } finally {
      await lock.release();
    }
  }

  private async applyOnce(host: string): Promise<DomainApplyResult> {
    // Checked again here: an earlier check proves nothing about the DNS now
    const { resolves, matchesServer } = await this.check(host);
    if (resolves.length === 0 || matchesServer === false) throw new ConflictError(DNS_MISMATCH_MESSAGE);

    const url = `https://${host}`;
    if (!this.deps.caddyAdminUrl) {
      // Nothing is saved: a domain here would replace PUBLIC_URL while the proxy keeps answering on another address
      return { proxy: 'not_configured', certificate: false, url };
    }

    const caddy = new CaddyAdmin(this.deps.caddyAdminUrl);
    let previous: string; // what a failure puts back
    let parsed: unknown;
    try {
      const earlier = await readPending(); // a failed restore leaves its record behind
      const running = await caddy.readConfig();
      previous = running;
      if (earlier !== null && earlier !== 'invalid' && (await readSavedDomain()) !== earlier.attemptedDomain
          && servesDomain(JSON.parse(running), earlier.attemptedDomain)) {
        // The proxy is still on that failed attempt: the original config stays the restore target
        previous = earlier.previous;
      }
      parsed = JSON.parse(previous);
      // Loading a config built from anything but an object (or the empty null) could lock the admin API out
      if (parsed !== null && (typeof parsed !== 'object' || Array.isArray(parsed))) throw new Error('The proxy config is not a JSON object');
      await storePending({ previous, attemptedDomain: host }); // so a restart during the wait can still put it back
    } catch (error) {
      logger.error('Could not prepare the proxy change', error as Error);
      throw new AppError(502, PROXY_FAILED_MESSAGE);
    }

    let done = false;
    try {
      await caddy.load(JSON.stringify(buildCaddyConfig(host, parsed)));
      if (await this.waitForCertificate(host)) {
        await saveDomain(host, true); // the domain and the removal of the pending record, in one transaction
        done = true;
      }
    } catch (error) {
      logger.error('Could not apply the proxy config', error as Error);
    }
    if (!done) {
      if (!(await restoreProxy(caddy, previous, this.deps.sleep))) {
        // The pending record stays: the next start tries the restore again
        throw new AppError(500, RESTORE_FAILED_MESSAGE);
      }
      await clearPending();
      throw new AppError(502, PROXY_FAILED_MESSAGE);
    }
    return { proxy: 'applied', certificate: true, url };
  }

  /** Back to the plain address: the base config is loaded, then the saved domain removed. A failure keeps both as they were */
  async clear(): Promise<void> {
    const lock = await acquireDomainLock();
    if (!lock) throw new ConflictError(BUSY_MESSAGE);
    try {
      await this.clearOnce();
    } finally {
      await lock.release();
    }
  }

  private async clearOnce(): Promise<void> {
    if (!this.deps.caddyAdminUrl) {
      await deleteDomain(); // the domain and a stale pending record, in one transaction
      return;
    }
    const caddy = new CaddyAdmin(this.deps.caddyAdminUrl);
    let previous: string;
    try {
      previous = await caddy.readConfig();
      const parsed: unknown = JSON.parse(previous);
      if (parsed !== null && (typeof parsed !== 'object' || Array.isArray(parsed))) throw new Error('The proxy config is not a JSON object');
      await caddy.load(JSON.stringify(buildBaseCaddyConfig(parsed)));
    } catch (error) {
      // A load that failed changed nothing: Caddy applies a config whole or not at all
      logger.error('Could not load the base proxy config', error as Error);
      throw new AppError(502, CLEAR_FAILED_MESSAGE);
    }
    try {
      await deleteDomain(); // the domain and a stale pending record, in one transaction
    } catch (error) {
      logger.error('Could not remove the saved domain; the previous proxy config is put back', error as Error);
      if (!(await restoreProxy(caddy, previous, this.deps.sleep))) throw new AppError(500, RESTORE_FAILED_MESSAGE);
      throw new AppError(502, CLEAR_FAILED_MESSAGE);
    }
  }

  private async waitForCertificate(host: string): Promise<boolean> {
    const deadline = this.deps.now() + this.deps.certificateWaitMs;
    for (;;) {
      try {
        if (await this.deps.certificateReady(host, Math.min(5000, Math.max(1, deadline - this.deps.now())))) return true;
      } catch {
        // not reachable yet: the certificate is still being issued
      }
      const remaining = deadline - this.deps.now();
      if (remaining <= 0) return false;
      await this.deps.sleep(Math.min(this.deps.pollIntervalMs, remaining));
    }
  }
}
