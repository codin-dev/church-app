import { DomainService, RESTORE_FAILED_MESSAGE } from './DomainService';
import { readSavedDomain } from './domainSettings';
import { readPending } from './proxyRecovery';
import { CaddyAdmin, servedHosts } from './caddyAdmin';
import { config } from '../config/env';
import { publicUrlConfig } from '../config/publicUrl';
import { AppError } from '../utils/errors';

export const WIZARD_OPEN_MESSAGE = 'Asistentul de configurare nu este terminat încă. Terminați-l mai întâi în browser, la adresa serverului (pasul „Adresa” din asistent); comanda aceasta e pentru după finalizare.';
export const NO_PROXY_MESSAGE = 'Acest server nu folosește serverul web inclus (Caddy), deci domeniul se gestionează în Coolify (sau în proxy-ul pe care îl folosiți), nu cu această comandă.';
export const NOT_RUNNING_MESSAGE = 'Aplicația nu răspunde. Porniți-o și încercați din nou.';
export const USAGE_MESSAGE = 'Folosire: manage.sh domain set <nume> | domain clear | domain show';
export const RESTORE_FAILED_CLI_MESSAGE = 'Revenirea la configurarea anterioară a serverului web (Caddy) nu a reușit. Serverul poate răspunde acum pe noul domeniu sau fără HTTPS. Rulați din nou "manage.sh domain set <nume>" sau "manage.sh domain clear"; verificați apoi cu "manage.sh domain show".';
/** Exit code of a change whose rollback failed: the caller must not claim that nothing changed */
export const EXIT_ROLLBACK_FAILED = 3;
const LOCAL_HEALTH_TIMEOUT_MS = 5000;

export interface DomainCliDeps {
  /** Made after the checks that cost nothing, so a refusal never waits on the running server */
  makeService: () => Promise<Pick<DomainService, 'apply' | 'clear'>>;
  isSetupComplete: () => Promise<boolean>;
  caddyAdminUrl: string;
  out: (line: string) => void;
  err: (line: string) => void;
}

/** The instance id of the server that is running, asked over the local port: this command is another process */
export async function fetchRunningInstanceId(port: string | number = config.server.port, fetchImpl: typeof fetch = fetch): Promise<string> {
  try {
    const response = await fetchImpl(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(LOCAL_HEALTH_TIMEOUT_MS) });
    const body = (await response.json()) as { instanceId?: unknown } | null;
    if (response.status === 200 && typeof body?.instanceId === 'string' && body.instanceId) return body.instanceId;
  } catch {
    // falls through to the same message
  }
  throw new AppError(502, NOT_RUNNING_MESSAGE);
}

/** The address the running server reports in /health; null when it does not answer */
export async function fetchRunningAddress(port: string | number = config.server.port, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await fetchImpl(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(LOCAL_HEALTH_TIMEOUT_MS) });
    const body = (await response.json()) as { address?: unknown } | null;
    return response.status === 200 && typeof body?.address === 'string' ? body.address : null;
  } catch {
    return null;
  }
}

const isRollbackFailure = (error: unknown): boolean => error instanceof AppError && error.message === RESTORE_FAILED_MESSAGE;
const messageOf = (error: unknown): string => (error instanceof AppError ? error.message : `Eroare neașteptată: ${(error as Error).message}`);

/** Returns the exit code. Every line for people is Romanian */
export async function runDomainSet(name: string | undefined, deps: DomainCliDeps): Promise<number> {
  if (!name) { deps.err(USAGE_MESSAGE); return 2; }
  if (!deps.caddyAdminUrl) { deps.err(NO_PROXY_MESSAGE); return 1; }
  if (!(await deps.isSetupComplete())) { deps.err(WIZARD_OPEN_MESSAGE); return 1; }
  try {
    const result = await (await deps.makeService()).apply(name);
    deps.out(`Domeniul a fost setat. Aplicația răspunde acum la ${result.url}`);
    return 0;
  } catch (error) {
    if (isRollbackFailure(error)) { deps.err(RESTORE_FAILED_CLI_MESSAGE); return EXIT_ROLLBACK_FAILED; }
    deps.err(messageOf(error));
    return 1;
  }
}

/** The checks that need no lock and no running server, so the caller can refuse before it asks anything */
export async function runDomainPreflight(kind: 'set' | 'clear', deps: Pick<DomainCliDeps, 'caddyAdminUrl' | 'isSetupComplete' | 'err'>): Promise<number> {
  if (!deps.caddyAdminUrl) { deps.err(NO_PROXY_MESSAGE); return 1; }
  if (kind === 'set' && !(await deps.isSetupComplete())) { deps.err(WIZARD_OPEN_MESSAGE); return 1; }
  return 0;
}

export async function runDomainClear(deps: DomainCliDeps): Promise<number> {
  if (!deps.caddyAdminUrl) { deps.err(NO_PROXY_MESSAGE); return 1; }
  try {
    await (await deps.makeService()).clear();
    deps.out('Domeniul a fost scos. Aplicația răspunde din nou la adresa IP a serverului, fără HTTPS.');
    return 0;
  } catch (error) {
    if (isRollbackFailure(error)) { deps.err(RESTORE_FAILED_CLI_MESSAGE); return EXIT_ROLLBACK_FAILED; }
    deps.err(messageOf(error));
    return 1;
  }
}

export async function runDomainShow(deps: Pick<DomainCliDeps, 'caddyAdminUrl' | 'out' | 'err'> & { fetchRunningAddress: () => Promise<string | null> }): Promise<number> {
  if (!deps.caddyAdminUrl) { deps.err(NO_PROXY_MESSAGE); return 1; }
  const saved = await readSavedDomain();
  const savedAddress = publicUrlConfig().frontendUrl;
  deps.out(saved ? `Domeniu salvat: ${saved}` : 'Niciun domeniu salvat: aplicația răspunde la adresa IP a serverului.');
  deps.out(`Adresa din setări: ${savedAddress}`);
  const running = await deps.fetchRunningAddress();
  if (running === null) {
    deps.out('Aplicația nu răspunde acum, deci adresa ei curentă nu poate fi citită.');
  } else {
    deps.out(`Adresa folosită acum de aplicație: ${running}`);
    if (running !== savedAddress) deps.out('Atenție: aplicația folosește încă altă adresă decât cea din setări. Rulați "manage.sh domain restart" ca schimbarea să se aplice.');
  }
  if ((await readPending()) !== null) deps.out('Atenție: o schimbare de domeniu a fost întreruptă; se anulează la următoarea pornire a aplicației ("manage.sh domain restart").');
  try {
    const hosts = servedHosts(JSON.parse(await new CaddyAdmin(deps.caddyAdminUrl).readConfig()));
    const expected = saved ? [saved] : [];
    if (hosts.length !== expected.length || hosts.some(host => !expected.includes(host))) {
      deps.out(`Atenție: serverul web (Caddy) răspunde pe ${hosts.length ? hosts.join(', ') : 'nicio adresă cu nume'}, iar domeniul salvat este ${saved ?? 'niciunul'}. Rulați din nou "manage.sh domain set <nume>" sau "manage.sh domain clear".`);
    } else if (saved) {
      deps.out('Serverul web răspunde pe acest domeniu.');
    }
  } catch {
    deps.out('Nu am putut citi configurarea serverului web (Caddy).');
  }
  return 0;
}
