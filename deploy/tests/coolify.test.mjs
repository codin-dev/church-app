import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const deployDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = 'compose.coolify.yml';
const SECRETS = [
  'DB_PASSWORD', 'JWT_SECRET', 'JWT_REFRESH_SECRET', 'EMAIL_SETTINGS_ENCRYPTION_KEY',
  'PUBLIC_CERTIFICATE_VERIFICATION_SECRET', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY',
];
const VALUES = Object.fromEntries([
  ...SECRETS.map(name => [name, `value-of-${name.toLowerCase()}`]),
  ['REGISTRY', 'registry.example.test/team'], ['APP_VERSION', '1.2.3'], ['APP_DOMAIN', 'church.example.test'],
]);

/** `docker compose config` (CLI only) with exactly the given variables: nothing else from this machine leaks in */
function config(values) {
  const dir = mkdtempSync(join(tmpdir(), 'coolify-test-'));
  try {
    cpSync(join(deployDir, FILE), join(dir, FILE));
    const env = { PATH: process.env.PATH, HOME: process.env.HOME, ...values };
    const result = spawnSync('docker', ['compose', '-f', FILE, 'config', '--format', 'json'], { cwd: dir, encoding: 'utf8', env });
    return { status: result.status, stderr: result.stderr, json: result.status === 0 ? JSON.parse(result.stdout) : null };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const resolved = config(VALUES);
const text = readFileSync(join(deployDir, FILE), 'utf8');

test('the coolify compose has no caddy, no published ports and no admin network', () => {
  assert.equal(resolved.status, 0, resolved.stderr);
  const { services, networks = {} } = resolved.json;
  assert.deepEqual(Object.keys(services).sort(), ['backend', 'frontend', 'postgres']);
  for (const [name, service] of Object.entries(services)) assert.equal(service.ports, undefined, `${name} publishes a port`);
  assert.equal(JSON.stringify(resolved.json).includes('caddy'), false);
  assert.equal(Object.keys(networks).includes('proxy_admin'), false);
  assert.equal(services.backend.environment.CADDY_ADMIN_URL, undefined);
  assert.doesNotMatch(text, /CADDY_ADMIN_URL|proxy_admin|container_name|^\s+ports:/m);
});

test('the frontend still gets INTERNAL_API_URL and only that', () => {
  const frontend = resolved.json.services.frontend;
  assert.deepEqual(frontend.environment, { INTERNAL_API_URL: 'http://church-api:3000/api/v1' });
  assert.equal(frontend.env_file, undefined);
  assert.match(frontend.healthcheck.test.join(' '), /127\.0\.0\.1:3001/);
});

test('every variable the stack needs is required with its name in the refusal, and no secret has a default', () => {
  for (const name of [...SECRETS, 'APP_DOMAIN', 'APP_VERSION', 'REGISTRY']) {
    assert.match(text, new RegExp(`\\$\\{${name}:\\?`), `${name} is not required`);
    const { [name]: _removed, ...others } = VALUES;
    const missing = config(others);
    assert.notEqual(missing.status, 0, `${name} can be left out`);
    assert.match(missing.stderr, new RegExp(name));
  }
  for (const name of SECRETS) assert.doesNotMatch(text, new RegExp(`\\$\\{${name}:-`));
  const backend = resolved.json.services.backend.environment;
  for (const name of SECRETS) assert.equal(backend[name], VALUES[name]);
});

test('the compose file is for a Raw deployment: labels keep their variables and nothing relies on injected env files', () => {
  assert.match(text, /Raw/);
  assert.doesNotMatch(text, /env_file/);
  // Resolved by Compose from the variables, never left as text
  const labels = JSON.stringify(resolved.json.services.backend.labels);
  assert.doesNotMatch(labels, /\$\{|\$\$/);
});

test('the backend takes the address from APP_DOMAIN, keeps /api/v1 and /health out of path stripping', () => {
  const backend = resolved.json.services.backend;
  assert.equal(backend.environment.PUBLIC_URL, 'https://church.example.test');
  assert.equal(backend.environment.NODE_ENV, 'production');
  // The marker that turns on the port refusal of the backend: set here, and only here
  assert.equal(backend.environment.DEPLOY_PLATFORM, 'coolify');
  assert.doesNotMatch(readFileSync(join(deployDir, 'compose.yml'), 'utf8'), /DEPLOY_PLATFORM/);
  const labels = backend.labels;
  assert.equal(labels['traefik.enable'], 'true');
  const rules = Object.entries(labels).filter(([key]) => key.endsWith('.rule')).map(([, value]) => value);
  assert.ok(rules.some(rule => rule.includes('PathPrefix(`/api/v1`)') && rule.includes('church.example.test')));
  assert.ok(rules.some(rule => rule.includes('Path(`/health`)')));
  assert.equal(Object.keys({ ...labels, ...resolved.json.services.frontend.labels }).some(key => /stripprefix|replacepath/i.test(key)), false);
  assert.equal(labels['traefik.http.services.church-api.loadbalancer.server.port'], '3000');
  assert.equal(resolved.json.services.frontend.labels['traefik.http.services.church-web.loadbalancer.server.port'], '3001');
});

test('the redirect to https is defined on both services, so either one can be deployed alone', () => {
  for (const [name, service] of [['backend', resolved.json.services.backend], ['frontend', resolved.json.services.frontend]]) {
    assert.equal(service.labels['traefik.http.middlewares.church-to-https.redirectscheme.scheme'], 'https', name);
  }
});

test('the proxy reaches backend and frontend on the external coolify network; the database stays on a private one', () => {
  const { services, networks } = resolved.json;
  assert.equal(networks.coolify.external, true);
  assert.equal(networks.app.external, undefined);
  for (const name of ['backend', 'frontend']) {
    assert.deepEqual(Object.keys(services[name].networks).sort(), ['app', 'coolify'], name);
    assert.equal(services[name].labels['traefik.docker.network'], 'coolify', name);
  }
  assert.deepEqual(Object.keys(services.postgres.networks), ['app']);
  // Names other stacks on the shared network cannot answer to: only the private network carries the aliases
  assert.deepEqual(services.backend.networks.app.aliases, ['church-api']);
  assert.deepEqual(services.postgres.networks.app.aliases, ['church-db']);
  assert.equal(services.backend.environment.DB_HOST, 'church-db');
});

test('the images come from the registry and the backend writes uploads and backups to volumes', () => {
  const { services, volumes } = resolved.json;
  assert.equal(services.backend.image, 'registry.example.test/team/church-app-backend:1.2.3');
  assert.equal(services.frontend.image, 'registry.example.test/team/church-app-frontend:1.2.3');
  assert.deepEqual(services.backend.volumes.map(v => v.target).sort(), ['/app/backups', '/app/uploads']);
  assert.deepEqual(Object.keys(volumes).sort(), ['backups', 'postgres_data', 'uploads']);
  assert.equal(services.backend.environment.BACKUP_DIR, '/app/backups/install');
});
