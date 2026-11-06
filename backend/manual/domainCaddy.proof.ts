/**
 * Manual proof: the real CaddyAdmin client and DomainService against a real Caddy (caddy:2-alpine) in a
 * throwaway Docker network with stub upstreams. Needs Docker. Containers and the network use the prefix
 * "t4proof-" and are removed afterwards. Run:  npx vitest run --config vitest.manual.config.ts
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import https from 'https';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => {
  const rows = new Map<string, string>();
  const query = async (sql: string, args: unknown[] = []) => {
    if (/^\s*(BEGIN|COMMIT|ROLLBACK)/.test(sql)) return { rows: [] };
    if (/DELETE/.test(sql)) { rows.delete(String(args[0])); return { rows: [] }; }
    if (/INSERT/.test(sql)) { rows.set(String(args[0]), String(args[1])); return { rows: [] }; }
    if (/SELECT setting_value/.test(sql)) return { rows: rows.has(String(args[0])) ? [{ setting_value: rows.get(String(args[0])) }] : [] };
    return { rows: [] };
  };
  return { rows, query };
});
vi.mock('../src/config/database', () => ({
  pool: { query: store.query, connect: async () => ({ query: store.query, release() {} }) },
}));

import { CaddyAdmin } from '../src/setup/caddyAdmin';
import { DomainService } from '../src/setup/DomainService';
import { probeHealth } from '../src/setup/healthProbe';
import { INSTANCE_ID } from '../src/setup/instance';
import { recoverPendingProxy } from '../src/setup/proxyRecovery';

const P = 't4proof-';
const NET = `${P}net`;
const HOST = 'biserica.exemplu.ro';
const ADMIN = 'http://127.0.0.1:22021';
const HTTPS_PORT = 28443;
const HTTP_PORT = 28081;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't4proof-'));
const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' });
const quiet = (...args: string[]) => { try { docker(...args); } catch { /* not there */ } };
const cleanup = () => {
  for (const name of ['caddy', 'backend', 'frontend']) quiet('rm', '-f', `${P}${name}`);
  quiet('network', 'rm', NET);
};
const caddyfile = (name: string, body: string) => { const file = path.join(dir, `${name}.Caddyfile`); fs.writeFileSync(file, body); return file; };
const run = (name: string, file: string, extra: string[]) =>
  docker('run', '-d', '--name', `${P}${name}`, '--network', NET, ...extra, '-v', `${file}:/etc/caddy/Caddyfile:ro`, 'caddy:2-alpine');

let root = '';
const tlsFetch = ((input: unknown) => new Promise<Response>((resolve, reject) => {
  const url = new URL(String(input));
  const req = https.request({ host: '127.0.0.1', port: HTTPS_PORT, servername: url.hostname, headers: { Host: url.hostname }, path: url.pathname, ca: root, timeout: 5000 }, res => {
    let body = '';
    res.on('data', chunk => (body += chunk));
    res.on('end', () => resolve(new Response(body, { status: res.statusCode })));
  });
  req.on('timeout', () => req.destroy(new Error('timeout')));
  req.on('error', reject);
  req.end();
})) as unknown as typeof fetch;
const viaCaddy = async (p: string) => { const r = await tlsFetch(`https://${HOST}${p}`); return `${r.status} ${await r.text()}`; };
const plain = async () => (await fetch(`http://127.0.0.1:${HTTP_PORT}/`)).text();
const service = (extra: Record<string, unknown> = {}) => new DomainService({
  resolve4: async () => ['8.8.8.8'], serverIp: '8.8.8.8', caddyAdminUrl: ADMIN,
  certificateReady: (h, ms) => probeHealth(`https://${h}`, ms, undefined, tlsFetch),
  sleep: ms => new Promise(r => setTimeout(r, Math.min(ms, 300))), certificateWaitMs: 20000, pollIntervalMs: 1000, ...extra,
});

describe.skipIf(process.env.SKIP_DOCKER_PROOF === '1')('real Caddy', () => {
  let original = '';
  beforeAll(async () => {
    cleanup();
    docker('network', 'create', NET);
    run('backend', caddyfile('backend', `{\n\tadmin off\n}\n:3000 {\n\thandle /health {\n\t\theader Content-Type application/json\n\t\trespond \`{"status":"ok","instanceId":"${INSTANCE_ID}"}\` 200\n\t}\n\thandle /health/detailed {\n\t\trespond "BACKEND-DETAILED-SECRET"\n\t}\n\thandle /api/v1/* {\n\t\trespond "backend-api"\n\t}\n\thandle {\n\t\trespond "backend-other"\n\t}\n}\n`), ['--network-alias', 'backend']);
    run('frontend', caddyfile('frontend', `{\n\tadmin off\n}\n:3001 {\n\trespond "frontend-stub"\n}\n`), ['--network-alias', 'frontend']);
    run('caddy', caddyfile('caddy', `{\n\tadmin 0.0.0.0:2019\n\tlocal_certs\n\tskip_install_trust\n}\n:80 {\n\trespond "old-config"\n}\n`),
      ['-p', `127.0.0.1:${HTTPS_PORT}:443`, '-p', `127.0.0.1:${HTTP_PORT}:80`, '-p', '127.0.0.1:22021:2019']);
    for (let i = 0; i < 40; i++) { try { original = await new CaddyAdmin(ADMIN).readConfig(); break; } catch { await new Promise(r => setTimeout(r, 500)); } }
    expect(original).not.toBe('');
  });
  afterAll(() => { cleanup(); fs.rmSync(dir, { recursive: true, force: true }); });

  it('the admin API refuses Node fetch with 403, and CaddyAdmin gets through', async () => {
    const response = await fetch(`${ADMIN}/config/`);
    console.log('PROOF fetch status', response.status, '| CaddyAdmin read ok:', original.length > 0);
    expect(response.status).toBe(403);
  });

  it('a failed certificate is rolled back on the real proxy', async () => {
    const error = await service({ certificateReady: async () => false, certificateWaitMs: 500 }).apply(HOST).catch(e => e);
    console.log('PROOF failed apply', error.statusCode, '| :80 =>', await plain(), '| pending:', store.rows.has('proxy_restore_pending'), '| domain:', store.rows.get('public_domain'));
    expect(error.statusCode).toBe(502);
    expect(await plain()).toBe('old-config');
    expect(store.rows.has('proxy_restore_pending')).toBe(false);
  });

  it('a good apply serves the app, with a TLS-validated health probe', async () => {
    root = docker('exec', `${P}caddy`, 'cat', '/data/caddy/pki/authorities/local/root.crt');
    const result = await service().apply(HOST);
    console.log('PROOF good apply', JSON.stringify(result), '| domain:', store.rows.get('public_domain'), '| pending:', store.rows.has('proxy_restore_pending'));
    console.log('PROOF /health', await viaCaddy('/health'));
    console.log('PROOF /api/v1/x', await viaCaddy('/api/v1/x'));
    console.log('PROOF /', await viaCaddy('/'));
    console.log('PROOF /health/detailed', await viaCaddy('/health/detailed'));
    console.log('PROOF wrong instance id accepted?', await probeHealth(`https://${HOST}`, 3000, 'someone-else', tlsFetch));
    expect(result).toMatchObject({ proxy: 'applied', certificate: true });
    expect(await viaCaddy('/api/v1/x')).toBe('200 backend-api');
    expect(await viaCaddy('/health/detailed')).toBe('200 frontend-stub');
    expect(await probeHealth(`https://${HOST}`, 3000, 'someone-else', tlsFetch)).toBe(false);
  });

  it('recovery: stale record after success, interrupted step, and a hand-repaired proxy', async () => {
    const admin = new CaddyAdmin(ADMIN);
    // 1. Applied and saved, but the record was left behind: recovery must not touch the good config
    store.rows.set('proxy_restore_pending', JSON.stringify({ previous: original, attemptedDomain: HOST }));
    await recoverPendingProxy(ADMIN, async () => undefined);
    console.log('PROOF stale-after-success: https / =>', await viaCaddy('/'), '| record:', store.rows.has('proxy_restore_pending'));
    expect(await viaCaddy('/')).toBe('200 frontend-stub');
    // 2. Crash before the save: domain not saved, proxy serves the attempt: roll back
    store.rows.delete('public_domain');
    store.rows.set('proxy_restore_pending', JSON.stringify({ previous: original, attemptedDomain: HOST }));
    await recoverPendingProxy(ADMIN, async () => undefined);
    console.log('PROOF interrupted: :80 =>', await plain(), '| record:', store.rows.has('proxy_restore_pending'));
    expect(await plain()).toBe('old-config');
    // 3. A later start with an old record, proxy repaired by hand to another domain: nothing is loaded
    store.rows.set('proxy_restore_pending', JSON.stringify({ previous: '{"apps":{}}', attemptedDomain: 'altul.exemplu.ro' }));
    await recoverPendingProxy(ADMIN, async () => undefined);
    console.log('PROOF hand-repaired: :80 =>', await plain(), '| record:', store.rows.has('proxy_restore_pending'), '| config still has admin:', (await admin.readConfig()).includes('"admin"'));
    expect(await plain()).toBe('old-config');
    expect(store.rows.has('proxy_restore_pending')).toBe(false);
  });

  it('a second apply while one runs gets 409 and the proxy ends on the right config', async () => {
    const slow = service({ certificateReady: async () => { await new Promise(r => setTimeout(r, 800)); return false; }, certificateWaitMs: 100 }).apply(HOST).catch(e => e.statusCode);
    await new Promise(r => setTimeout(r, 200));
    const second = await service().apply('altul.exemplu.ro').catch(e => e.statusCode);
    console.log('PROOF concurrent: first', await slow, 'second', second, '| :80 =>', await plain());
    expect(second).toBe(409);
    expect(await plain()).toBe('old-config');
  });

});
