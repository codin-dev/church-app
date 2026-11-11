import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const deployDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const SERVER_IP = '203.0.113.9';

/** Resolves the real compose file with `docker compose config` (the CLI only, no daemon) in a copy that has a filled .env */
function resolveCompose(files = ['compose.yml']) {
  const dir = mkdtempSync(join(tmpdir(), 'compose-test-'));
  try {
    for (const name of ['compose.yml', 'compose.source.yml', 'Caddyfile']) cpSync(join(deployDir, name), join(dir, name));
    const filled = readFileSync(join(deployDir, '.env.example'), 'utf8')
      .replace(/^APP_VERSION=$/m, 'APP_VERSION=1.2.3')
      .replace(/^DB_PASSWORD=$/m, 'DB_PASSWORD=test-password')
      .replace(/^SERVER_PUBLIC_IP=$/m, `SERVER_PUBLIC_IP=${SERVER_IP}`);
    writeFileSync(join(dir, '.env'), filled);
    const args = ['compose', ...files.flatMap(file => ['-f', file]), 'config', '--format', 'json'];
    // Shell variables win over .env: release.sh runs this test with REGISTRY set, and a real release always does
    const env = { ...process.env };
    for (const name of ['REGISTRY', 'APP_VERSION', 'COMPOSE_FILE', 'COMPOSE_PROJECT_NAME', 'HTTP_PORT', 'HTTPS_PORT', 'DB_PASSWORD', 'SERVER_PUBLIC_IP']) delete env[name];
    const result = spawnSync('docker', args, { cwd: dir, encoding: 'utf8', env });
    assert.equal(result.status, 0, `docker compose config failed: ${result.stderr}`);
    return JSON.parse(result.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const compose = resolveCompose();
const published = service => (compose.services[service].ports ?? []).map(port => Number(port.published));

test('compose publishes only 80 and 443', () => {
  assert.deepEqual(Object.keys(compose.services).sort(), ['backend', 'caddy', 'frontend', 'postgres']);
  assert.deepEqual(published('caddy').sort((a, b) => a - b), [80, 443]);
  for (const name of ['postgres', 'backend', 'frontend']) assert.deepEqual(published(name), [], `${name} publishes a port`);
  assert.equal(JSON.stringify(compose).includes('2019:'), false);
});

test('the admin port is never published and only caddy and backend share its network', () => {
  assert.equal(published('caddy').includes(2019), false);
  const members = Object.entries(compose.services).filter(([, s]) => 'proxy_admin' in (s.networks ?? {})).map(([name]) => name);
  assert.deepEqual(members.sort(), ['backend', 'caddy']);
  assert.equal(compose.networks.proxy_admin.internal, true);
  // The name the admin API listens on exists on proxy_admin only, never on the app network
  assert.deepEqual(compose.services.caddy.networks.proxy_admin.aliases, ['caddy-admin']);
  assert.equal(compose.services.caddy.networks.app?.aliases, undefined);
  assert.match(readFileSync(join(deployDir, 'Caddyfile'), 'utf8'), /admin caddy-admin:2019/);
});

test('no service has a fixed container name', () => {
  for (const [name, service] of Object.entries(compose.services)) assert.equal(service.container_name, undefined, name);
  assert.equal(compose.name, 'church-app');
});

test('INTERNAL_API_URL is set for the frontend, which never gets the secrets', () => {
  const frontend = compose.services.frontend;
  assert.equal(frontend.environment.INTERNAL_API_URL, 'http://backend:3000/api/v1');
  assert.equal(frontend.environment.JWT_SECRET, undefined);
  assert.equal(frontend.environment.DB_PASSWORD, undefined);
});

test('CADDY_ADMIN_URL, SERVER_PUBLIC_IP and BACKUP_DIR reach the backend', () => {
  const env = compose.services.backend.environment;
  assert.equal(env.CADDY_ADMIN_URL, 'http://caddy-admin:2019');
  assert.equal(env.SERVER_PUBLIC_IP, SERVER_IP);
  assert.equal(env.BACKUP_DIR, '/app/backups/install');
  assert.equal(env.DB_HOST, 'postgres');
  assert.equal(env.DB_USER, 'church_user');
  assert.deepEqual(compose.services.backend.tmpfs, ['/tmp']);
});

test('caddy keeps its saved config and data in volumes and starts with --resume', () => {
  const caddy = compose.services.caddy;
  assert.match(caddy.command.join(' '), /caddy run --resume --config \/etc\/caddy\/Caddyfile --adapter caddyfile/);
  const targets = caddy.volumes.filter(v => v.type === 'volume').map(v => `${v.source}:${v.target}`);
  assert.deepEqual(targets.sort(), ['caddy_config:/config', 'caddy_data:/data']);
  assert.deepEqual(Object.keys(compose.volumes).sort(), ['backups', 'caddy_config', 'caddy_data', 'postgres_data', 'uploads']);
});

test('the registry image names are versioned and the source file only adds a build', () => {
  assert.equal(compose.services.backend.image, 'local/church-app-backend:1.2.3');
  assert.equal(compose.services.frontend.image, 'local/church-app-frontend:1.2.3');
  const source = resolveCompose(['compose.yml', 'compose.source.yml']);
  assert.match(source.services.backend.build.context, /backend$/);
  assert.match(source.services.frontend.build.context, /frontend$/);
  assert.equal(source.services.backend.image, compose.services.backend.image);
});

test('.env.example has every setting the stack and the backend read from it', () => {
  const text = readFileSync(join(deployDir, '.env.example'), 'utf8');
  for (const key of ['REGISTRY', 'APP_VERSION', 'DB_USER', 'DB_NAME', 'DB_PASSWORD', 'JWT_SECRET', 'JWT_REFRESH_SECRET',
    'EMAIL_SETTINGS_ENCRYPTION_KEY', 'PUBLIC_CERTIFICATE_VERIFICATION_SECRET', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY',
    'PUBLIC_URL', 'SERVER_PUBLIC_IP', 'CADDY_ADMIN_URL', 'BACKUP_DIR']) {
    assert.match(text, new RegExp(`^${key}=`, 'm'), key);
  }
  assert.match(text, /^DB_USER=church_user$/m);
  assert.match(text, /^DB_NAME=church_db$/m);
});

test('caddy is pinned to a minor version, and the backend runs in production mode', () => {
  assert.match(compose.services.caddy.image, /^caddy:\d+\.\d+-alpine$/);
  assert.equal(compose.services.backend.environment.NODE_ENV, 'production');
});

test('the Caddyfile serves only h1 and h2', () => {
  assert.match(readFileSync(join(deployDir, 'Caddyfile'), 'utf8'), /servers \{\s*protocols h1 h2\s*\}/);
});

test('every compose file uses postgres:17-alpine', () => {
  const repoRoot = join(deployDir, '..');
  for (const file of ['deploy/compose.yml', 'deploy/compose.coolify.yml', 'docker-compose.yml', 'docker-compose.prod.yml']) {
    const text = readFileSync(join(repoRoot, file), 'utf8');
    assert.ok(text.includes('postgres:17-alpine'), `${file} must use postgres:17-alpine`);
    assert.ok(!text.includes('postgres:15'), `${file} must not mention postgres:15`);
  }
  assert.ok(readFileSync(join(repoRoot, 'backend/Dockerfile'), 'utf8').includes('FROM postgres:17-alpine AS pgtools'));
});
