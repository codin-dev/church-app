import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const deployDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(deployDir, 'coolify-compose.sh');
const RELEASE = 'REGISTRY=registry.example.test/team\nAPP_VERSION=1.2.3\n';

// What Coolify puts in the magic variables on the first deploy (made-up values of the right shape)
const MAGIC = {
  SERVICE_PASSWORD_64_DBPASSWORD: 'p'.repeat(64),
  SERVICE_HEX_64_JWTSECRET: 'a'.repeat(64),
  SERVICE_HEX_64_JWTREFRESH: 'b'.repeat(64),
  SERVICE_HEX_64_EMAILKEY: 'c'.repeat(64),
  SERVICE_HEX_64_CERTSECRET: 'd'.repeat(64),
  SERVICE_URL_FRONTEND: 'https://church.example.test',
  SERVICE_URL_FRONTEND_3001: 'https://church.example.test:3001',
};
// Backend variable <- the magic variable that feeds it
const SECRET_SOURCES = {
  DB_PASSWORD: 'SERVICE_PASSWORD_64_DBPASSWORD',
  JWT_SECRET: 'SERVICE_HEX_64_JWTSECRET',
  JWT_REFRESH_SECRET: 'SERVICE_HEX_64_JWTREFRESH',
  EMAIL_SETTINGS_ENCRYPTION_KEY: 'SERVICE_HEX_64_EMAILKEY',
  PUBLIC_CERTIFICATE_VERIFICATION_SECRET: 'SERVICE_HEX_64_CERTSECRET',
};

/** Runs coolify-compose.sh against a release.env with the given content (null: no file at all) */
function render(releaseEnv) {
  const dir = mkdtempSync(join(tmpdir(), 'coolify-render-'));
  try {
    const file = join(dir, 'release.env');
    if (releaseEnv !== null) writeFileSync(file, releaseEnv);
    const env = { PATH: process.env.PATH, HOME: process.env.HOME, RELEASE_ENV_FILE: file };
    const r = spawnSync('bash', [SCRIPT], { encoding: 'utf8', env });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** `docker compose config` (CLI only, no daemon) on the given text with exactly the given variables */
function config(text, values) {
  const dir = mkdtempSync(join(tmpdir(), 'coolify-config-'));
  try {
    writeFileSync(join(dir, 'compose.yml'), text);
    const env = { PATH: process.env.PATH, HOME: process.env.HOME, ...values };
    const r = spawnSync('docker', ['compose', '-f', 'compose.yml', 'config', '--format', 'json'], { cwd: dir, encoding: 'utf8', env });
    return { status: r.status, stderr: r.stderr, json: r.status === 0 ? JSON.parse(r.stdout) : null };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const rendered = render(RELEASE);
const resolved = config(rendered.stdout, MAGIC);
const services = () => resolved.json.services;

test('coolify-compose.sh prints the file with the release filled in, and nothing else', () => {
  assert.equal(rendered.status, 0, rendered.stderr);
  assert.equal(rendered.stderr, '');
  assert.doesNotMatch(rendered.stdout, /@@/);
  assert.equal(resolved.status, 0, resolved.stderr);
  assert.equal(resolved.stderr, '');
  // The checked-in file keeps the placeholders: the values exist only in the tagged release.env
  const source = readFileSync(join(deployDir, 'compose.coolify.yml'), 'utf8');
  assert.match(source, /image: @@REGISTRY@@\/church-app-backend:\$\{APP_VERSION:-@@APP_VERSION@@\}/);
});

test('images come from the release registry at the release version; postgres is postgres:17-alpine', () => {
  const s = services();
  assert.deepEqual(Object.keys(s).sort(), ['backend', 'frontend', 'postgres']);
  assert.equal(s.backend.image, 'registry.example.test/team/church-app-backend:1.2.3');
  assert.equal(s.frontend.image, 'registry.example.test/team/church-app-frontend:1.2.3');
  assert.equal(s.postgres.image, 'postgres:17-alpine');
});

test('APP_VERSION defaults to the release and can be changed in Coolify', () => {
  assert.equal(services().backend.environment.APP_VERSION, '1.2.3');
  assert.equal(services().frontend.environment.APP_VERSION, '1.2.3');
  const newer = config(rendered.stdout, { ...MAGIC, APP_VERSION: '1.3.0' });
  assert.equal(newer.status, 0, newer.stderr);
  assert.equal(newer.json.services.backend.image, 'registry.example.test/team/church-app-backend:1.3.0');
  assert.equal(newer.json.services.frontend.image, 'registry.example.test/team/church-app-frontend:1.3.0');
  assert.equal(newer.json.services.backend.environment.APP_VERSION, '1.3.0');
});

test('every secret is a Coolify magic variable, and postgres shares the database password', () => {
  const backend = services().backend.environment;
  for (const [name, source] of Object.entries(SECRET_SOURCES)) {
    assert.match(rendered.stdout, new RegExp(`${name}: \\$\\{${source}\\}`), `${name} is not fed by ${source}`);
    assert.equal(backend[name], MAGIC[source], name);
  }
  assert.match(rendered.stdout, /POSTGRES_PASSWORD: \$\{SERVICE_PASSWORD_64_DBPASSWORD\}/);
  assert.equal(services().postgres.environment.POSTGRES_PASSWORD, MAGIC.SERVICE_PASSWORD_64_DBPASSWORD);
  // Coolify reads <generator>_<identifier>; an identifier with an underscore would be cut in two
  const code = rendered.stdout.split('\n').filter(line => !/^\s*#/.test(line)).join('\n');
  const names = [...new Set(code.match(/\bSERVICE_[A-Z0-9_]+/g))];
  assert.ok(names.length >= 7, names.join(' '));
  for (const name of names) {
    assert.match(name, /^SERVICE_(PASSWORD_64_[A-Z0-9]+|HEX_64_[A-Z0-9]+|URL_(FRONTEND|BACKEND)(_\d+)?)$/, name);
  }
  // HEX_64 is bin2hex(random_bytes(32)): exactly the 64 hex characters the email key must have
  assert.match(rendered.stdout, /SERVICE_HEX_64: bin2hex\(random_bytes\(32\)\)/);
  assert.match(rendered.stdout, /bootstrap\/helpers\/shared\.php/);
});

test('Coolify routes /api/v1 to the backend and the rest to the frontend; the address is the frontend URL', () => {
  const { backend, frontend } = services();
  assert.equal(backend.environment.SERVICE_URL_BACKEND_3000, '/api/v1');
  assert.ok('SERVICE_URL_FRONTEND_3001' in frontend.environment);
  assert.equal(backend.environment.PUBLIC_URL, MAGIC.SERVICE_URL_FRONTEND);
  assert.equal(backend.environment.DEPLOY_PLATFORM, 'coolify');
  assert.equal(backend.environment.API_PREFIX, '/api/v1');
  assert.equal(backend.environment.DB_HOST, 'postgres');
  assert.equal(frontend.environment.INTERNAL_API_URL, 'http://backend:3000/api/v1');
  assert.match(backend.healthcheck.test.join(' '), /127\.0\.0\.1:3000\/health/);
  assert.match(frontend.healthcheck.test.join(' '), /127\.0\.0\.1:3001\//);
});

test('nothing publishes a port and nothing is left of the Raw mode, Traefik labels or Caddy', () => {
  for (const [name, service] of Object.entries(services())) {
    assert.equal(service.ports, undefined, `${name} publishes a port`);
    assert.equal(service.labels, undefined, `${name} has labels`);
    assert.equal(service.env_file, undefined, `${name} has an env file`);
  }
  assert.doesNotMatch(rendered.stdout, /traefik|Raw|ROUTER_NAME|APP_DOMAIN|caddy|container_name|^\s+ports:/im);
});

test('the frontend is given no secret', () => {
  const frontend = services().frontend.environment;
  assert.deepEqual(Object.keys(frontend).sort(), ['APP_VERSION', 'INTERNAL_API_URL', 'SERVICE_URL_FRONTEND_3001']);
  const secrets = Object.values(SECRET_SOURCES).map(source => MAGIC[source]);
  for (const value of Object.values(frontend)) assert.equal(secrets.includes(value), false);
});

test('optional settings are listed with defaults, and an empty value is what the backend expects', () => {
  const backend = services().backend.environment;
  assert.deepEqual({
    WEBAUTHN_RP_ID: backend.WEBAUTHN_RP_ID, VAPID_PUBLIC_KEY: backend.VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY: backend.VAPID_PRIVATE_KEY,
    BACKUP_KEEP: backend.BACKUP_KEEP, JWT_ACCESS_EXPIRY: backend.JWT_ACCESS_EXPIRY, JWT_REFRESH_EXPIRY: backend.JWT_REFRESH_EXPIRY,
    RATE_LIMIT_WINDOW_MS: backend.RATE_LIMIT_WINDOW_MS, RATE_LIMIT_MAX_REQUESTS: backend.RATE_LIMIT_MAX_REQUESTS,
    PUBLIC_CERTIFICATE_OTP_RATE_LIMIT_PER_HOUR: backend.PUBLIC_CERTIFICATE_OTP_RATE_LIMIT_PER_HOUR,
    NOTIFICATION_PROVIDER: backend.NOTIFICATION_PROVIDER,
    GEOCODING_PROVIDER_ORDER: backend.GEOCODING_PROVIDER_ORDER, GEOAPIFY_GEOCODING_KEY: backend.GEOAPIFY_GEOCODING_KEY,
    TOMTOM_GEOCODING_KEY: backend.TOMTOM_GEOCODING_KEY, TOMTOM_GEOCODING_STORAGE_APPROVED: backend.TOMTOM_GEOCODING_STORAGE_APPROVED,
    TOMTOM_GEOCODING_COMPARISON_APPROVED: backend.TOMTOM_GEOCODING_COMPARISON_APPROVED,
  }, {
    WEBAUTHN_RP_ID: '', VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '', BACKUP_KEEP: '7', JWT_ACCESS_EXPIRY: '15m',
    JWT_REFRESH_EXPIRY: '7d', RATE_LIMIT_WINDOW_MS: '900000', RATE_LIMIT_MAX_REQUESTS: '1000',
    PUBLIC_CERTIFICATE_OTP_RATE_LIMIT_PER_HOUR: '200', NOTIFICATION_PROVIDER: 'console',
    GEOCODING_PROVIDER_ORDER: '', GEOAPIFY_GEOCODING_KEY: '', TOMTOM_GEOCODING_KEY: '',
    TOMTOM_GEOCODING_STORAGE_APPROVED: 'false', TOMTOM_GEOCODING_COMPARISON_APPROVED: 'false',
  });
  const set = config(rendered.stdout, {
    ...MAGIC, VAPID_PUBLIC_KEY: 'old-public', VAPID_PRIVATE_KEY: 'old-private', BACKUP_KEEP: '14',
    GEOCODING_PROVIDER_ORDER: 'geoapify', GEOAPIFY_GEOCODING_KEY: 'example',
  });
  assert.equal(set.status, 0, set.stderr);
  assert.equal(set.json.services.backend.environment.VAPID_PUBLIC_KEY, 'old-public');
  assert.equal(set.json.services.backend.environment.VAPID_PRIVATE_KEY, 'old-private');
  assert.equal(set.json.services.backend.environment.BACKUP_KEEP, '14');
  assert.equal('VAPID_PUBLIC_KEY' in set.json.services.frontend.environment, false);
  assert.equal(set.json.services.backend.environment.GEOCODING_PROVIDER_ORDER, 'geoapify');
  assert.equal(set.json.services.backend.environment.GEOAPIFY_GEOCODING_KEY, 'example');
  assert.equal('GEOAPIFY_GEOCODING_KEY' in set.json.services.frontend.environment, false);
});

test('the backend keeps uploads and backups in volumes, next to the database volume', () => {
  const { services: s, volumes } = resolved.json;
  assert.deepEqual(Object.keys(volumes).sort(), ['backups', 'postgres_data', 'uploads']);
  assert.deepEqual(s.backend.volumes.map(v => v.target).sort(), ['/app/backups', '/app/uploads']);
  assert.deepEqual(s.postgres.volumes.map(v => v.target), ['/var/lib/postgresql/data']);
  assert.equal(s.backend.environment.BACKUP_DIR, '/app/backups/install');
});

test('a release.env that still has placeholders is refused in Romanian, with nothing on stdout', () => {
  for (const content of ['REGISTRY=<registry>\nAPP_VERSION=1.2.3\n', 'REGISTRY=registry.example.test/team\nAPP_VERSION=<version>\n']) {
    const r = render(content);
    assert.notEqual(r.status, 0, content);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /Eroare: .*release\.env.*valori de completat/);
  }
  // The branch copy of release.env is a placeholder too
  const branch = spawnSync('bash', [SCRIPT], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME } });
  assert.notEqual(branch.status, 0);
  assert.equal(branch.stdout, '');
  assert.match(branch.stderr, /valori de completat/);
});

test('a missing release.env or a malformed value is refused', () => {
  const missing = render(null);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /Eroare: .*release\.env/);
  for (const content of [
    'APP_VERSION=1.2.3\n',
    'REGISTRY=registry.example.test/team\n',
    'REGISTRY=registry.example.test/team|x\nAPP_VERSION=1.2.3\n',
    'REGISTRY=registry.example.test/team\nAPP_VERSION=1.2\n',
  ]) {
    const r = render(content);
    assert.notEqual(r.status, 0, content);
    assert.equal(r.stdout, '', content);
    assert.match(r.stderr, /Eroare: /, content);
  }
});
