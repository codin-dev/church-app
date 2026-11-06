import http from 'http';
import https from 'https';

/** Talks to the Caddy admin API. The admin URL comes from config only, never from a request. */

const REQUEST_TIMEOUT_MS = 10000;
export const BACKEND_UPSTREAM = 'backend:3000';
export const FRONTEND_UPSTREAM = 'frontend:3001';

const proxy = (dial: string) => ({ handler: 'reverse_proxy', upstreams: [{ dial }] });

type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);

export const ADMIN_LISTEN = 'caddy-admin:2019';
export const MAINTENANCE_MESSAGE = 'Aplicația se actualizează. Reveniți în câteva minute.';
const MAINTENANCE_PAGE = '<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
  + '<title>Aplicația se actualizează</title></head><body style="font-family:sans-serif;font-size:1.5rem;text-align:center;padding:3rem 1rem">'
  + `<p>${MAINTENANCE_MESSAGE}</p></body></html>`;

/** Keeps the setup code (it travels in the first address) and the Referer out of every log line, error logs included */
const LOGGING = {
  logs: {
    default: {
      encoder: {
        format: 'filter',
        wrap: { format: 'json' },
        fields: {
          'request>uri': { filter: 'query', actions: [{ type: 'delete', parameter: 'code' }] },
          'request>headers>Referer': { filter: 'delete' },
        },
      },
    },
  },
};

/** Backend and frontend routes shared by both configs. Exact match on /health: /health/detailed stays private */
const appRoutes = () => [
  { match: [{ path: ['/health'] }], handle: [proxy(BACKEND_UPSTREAM)] },
  { match: [{ path: ['/api/v1/*'] }], handle: [proxy(BACKEND_UPSTREAM)] },
  { handle: [proxy(FRONTEND_UPSTREAM)] },
];

/** 503 with the maintenance page when the backend or frontend does not answer (an update, a restart) */
const maintenanceErrors = () => ({
  routes: [{
    match: [{ expression: '{http.error.status_code} in [502, 503, 504]' }],
    handle: [{
      handler: 'static_response',
      status_code: 503,
      headers: { 'Content-Type': ['text/html; charset=utf-8'], 'Retry-After': ['30'] },
      body: MAINTENANCE_PAGE,
    }],
  }],
});

/**
 * What the previous config held (admin address, storage, other apps) is kept; only the HTTP server is
 * replaced. Without a previous config the admin address and the log filter are set here: a config
 * loaded without an admin block would move the admin API back to localhost and lock the backend out.
 */
function withServer(previous: unknown, server: JsonObject): JsonObject {
  const base = isObject(previous) ? previous : {};
  const apps = isObject(base.apps) ? base.apps : {};
  return {
    ...base,
    admin: base.admin ?? { listen: ADMIN_LISTEN },
    logging: base.logging ?? LOGGING,
    // protocols: UDP 443 is not published, so HTTP/3 must not be advertised
    apps: { ...apps, http: { servers: { srv0: { ...server, protocols: ['h1', 'h2'], errors: maintenanceErrors() } } } },
  };
}

/** The Caddy config for one validated domain, on :443 (certificates are issued automatically) */
export function buildCaddyConfig(domain: string, previous: unknown = null): JsonObject {
  return withServer(previous, {
    listen: [':443'],
    routes: [{
      match: [{ host: [domain] }],
      handle: [{ handler: 'subroute', routes: appRoutes() }],
      terminal: true,
    }],
  });
}

/** The same routes for any host on :80: the config before a domain is set, and after it is cleared */
export function buildBaseCaddyConfig(previous: unknown = null): JsonObject {
  return withServer(previous, {
    listen: [':80'],
    routes: [{ handle: [{ handler: 'subroute', routes: appRoutes() }], terminal: true }],
  });
}

/** Every host some route of the config matches: the domains the proxy serves */
export function servedHosts(config: unknown): string[] {
  if (!isObject(config) || !isObject(config.apps) || !isObject(config.apps.http) || !isObject(config.apps.http.servers)) return [];
  const hosts = new Set<string>();
  for (const server of Object.values(config.apps.http.servers)) {
    if (!isObject(server) || !Array.isArray(server.routes)) continue;
    for (const route of server.routes) {
      if (!isObject(route) || !Array.isArray(route.match)) continue;
      for (const m of route.match) if (isObject(m) && Array.isArray(m.host)) for (const h of m.host) if (typeof h === 'string') hosts.add(h);
    }
  }
  return [...hosts];
}

/** True when some route of the config matches the host: the proxy is serving that domain */
export function servesDomain(config: unknown, domain: string): boolean {
  if (!isObject(config) || !isObject(config.apps) || !isObject(config.apps.http) || !isObject(config.apps.http.servers)) return false;
  return Object.values(config.apps.http.servers).some(server =>
    isObject(server) && Array.isArray(server.routes) && server.routes.some(route =>
      isObject(route) && Array.isArray(route.match) && route.match.some(m => isObject(m) && Array.isArray(m.host) && m.host.includes(domain))));
}

interface AdminResponse { status: number; text: string }

/**
 * Plain node:http on purpose: Node's fetch always sends Sec-Fetch-Mode, and Caddy's admin API
 * answers 403 to any request that carries it.
 */
function request(baseUrl: string, path: string, method: 'GET' | 'POST', body?: string): Promise<AdminResponse> {
  return new Promise((resolve, reject) => {
    const url = new URL(path, `${baseUrl}/`);
    const send = url.protocol === 'https:' ? https.request : http.request;
    const headers: Record<string, string | number> = body === undefined ? {} : { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) };
    const req = send(url, { method, headers, timeout: REQUEST_TIMEOUT_MS }, res => {
      const chunks: Buffer[] = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Caddy admin did not answer in time')));
    req.on('error', reject);
    req.end(body);
  });
}

export class CaddyAdmin {
  constructor(private readonly baseUrl: string) {}

  /** The running config as text, kept exactly so it can be loaded back */
  async readConfig(): Promise<string> {
    const response = await request(this.baseUrl, '/config/', 'GET');
    if (response.status < 200 || response.status > 299) throw new Error(`Caddy admin answered ${response.status} to the config read`);
    return response.text;
  }

  async load(config: string): Promise<void> {
    const response = await request(this.baseUrl, '/load', 'POST', config);
    if (response.status < 200 || response.status > 299) throw new Error(`Caddy admin answered ${response.status} to the config load`);
  }
}
