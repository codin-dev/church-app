import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { buildBaseCaddyConfig, buildCaddyConfig, MAINTENANCE_MESSAGE } from '../caddyAdmin';

type Json = any;
const servers = (config: Json) => config.apps.http.servers;
const firstServer = (config: Json) => servers(config).srv0;
/** The routes that choose between backend and frontend, whatever the outer match (host or none) */
const innerRoutes = (config: Json): Json[] => firstServer(config).routes[0].handle[0].routes;

const configs: Array<[string, () => Json]> = [
  ['domain config', () => buildCaddyConfig('exemplu.ro')],
  ['base config', () => buildBaseCaddyConfig()],
];

describe.each(configs)('%s', (_name, build) => {
  it('routes /api/v1 and exact /health to the backend and the rest to the frontend', () => {
    const [health, api, rest] = innerRoutes(build());
    expect(health.match).toEqual([{ path: ['/health'] }]);
    expect(health.handle[0].upstreams).toEqual([{ dial: 'backend:3000' }]);
    expect(api.match).toEqual([{ path: ['/api/v1/*'] }]);
    expect(api.handle[0].upstreams).toEqual([{ dial: 'backend:3000' }]);
    expect(rest.match).toBeUndefined();
    expect(rest.handle[0].upstreams).toEqual([{ dial: 'frontend:3001' }]);
  });

  it('serves only HTTP/1.1 and HTTP/2', () => {
    expect(firstServer(build()).protocols).toEqual(['h1', 'h2']);
  });

  it('answers 503 with the Romanian maintenance page when the upstream is down', () => {
    const [errorRoute] = firstServer(build()).errors.routes;
    expect(errorRoute.match[0].expression).toContain('502');
    expect(errorRoute.match[0].expression).toContain('503');
    expect(errorRoute.match[0].expression).toContain('504');
    const response = errorRoute.handle[0];
    expect(response.handler).toBe('static_response');
    expect(response.status_code).toBe(503);
    expect(response.body).toContain('Aplicația se actualizează. Reveniți în câteva minute.');
    expect(response.headers['Content-Type'][0]).toContain('text/html');
  });

  it('keeps the admin address and removes the setup code from every logged uri', () => {
    const config = build();
    expect(config.admin.listen).toBe('caddy-admin:2019');
    expect(config.admin.enforce_origin).toBeUndefined();
    const fields = config.logging.logs.default.encoder.fields;
    expect(fields['request>uri']).toEqual({ filter: 'query', actions: [{ type: 'delete', parameter: 'code' }] });
    expect(fields['request>headers>Referer']).toEqual({ filter: 'delete' });
  });
});

describe('listen addresses', () => {
  it('the base config serves any host on :80 and the domain config serves its host on :443', () => {
    expect(firstServer(buildBaseCaddyConfig()).listen).toEqual([':80']);
    expect(firstServer(buildBaseCaddyConfig()).routes[0].match).toBeUndefined();
    expect(firstServer(buildCaddyConfig('exemplu.ro')).listen).toEqual([':443']);
    expect(firstServer(buildCaddyConfig('exemplu.ro')).routes[0].match).toEqual([{ host: ['exemplu.ro'] }]);
  });

  it('keeps what the previous config held (admin, logging, other apps)', () => {
    const previous = { admin: { listen: '0.0.0.0:2019' }, apps: { tls: { x: 1 } }, logging: { logs: { default: { level: 'WARN' } } } };
    for (const config of [buildCaddyConfig('exemplu.ro', previous), buildBaseCaddyConfig(previous)] as Json[]) {
      expect(config.admin.listen).toBe('0.0.0.0:2019');
      expect(config.apps.tls).toEqual({ x: 1 });
      expect(config.logging.logs.default.level).toBe('WARN');
    }
  });
});

describe('Caddyfile', () => {
  const caddyfile = readFileSync(join(__dirname, '../../../../deploy/Caddyfile'), 'utf8');

  it('carries the same maintenance sentence, admin address and code filter as the JSON configs', () => {
    expect(caddyfile).toContain(MAINTENANCE_MESSAGE);
    expect(caddyfile).toMatch(/admin caddy-admin:2019/);
    expect(caddyfile).not.toContain('enforce_origin');
    expect(caddyfile).toMatch(/request>uri query \{\s*delete code/);
  });
});
