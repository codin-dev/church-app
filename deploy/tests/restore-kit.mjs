import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const deployDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = ['bash', 'sh', 'env', 'sed', 'awk', 'tr', 'head', 'tail', 'cat', 'sort', 'mktemp', 'chmod', 'mv', 'rm', 'dirname', 'basename',
  'wc', 'grep', 'mkdir', 'kill', 'sleep', 'date', 'cp', 'perl', 'ls', 'touch', 'cut', 'printf', 'true', 'umask', 'tar', 'gzip', 'find', 'git', 'rmdir'];
const which = name => spawnSync('bash', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();
export const CONFIRM = 'RESTAURARE\n';

/** A copy of the deploy scripts with a fake docker and a .env that holds the install's own settings */
export function sandbox(installedVersion = '1.2.0') {
  const root = mkdtempSync(join(tmpdir(), 'restore-test-'));
  const deploy = join(root, 'deploy');
  const bin = join(root, 'bin');
  const sys = join(root, 'sys');
  for (const dir of [deploy, bin, sys, join(root, 'state')]) mkdirSync(dir);
  for (const name of ['manage.sh', 'restore.sh', 'restore-secrets.sh', 'backup.sh', 'domain.sh', 'lib.sh', 'update.sh', 'rollback.sh']) copyFileSync(join(deployDir, name), join(deploy, name));
  chmodSync(join(deploy, 'manage.sh'), 0o755);
  chmodSync(join(deploy, 'restore.sh'), 0o755);
  chmodSync(join(deploy, 'backup.sh'), 0o755);
  chmodSync(join(deploy, 'domain.sh'), 0o755);
  chmodSync(join(deploy, 'update.sh'), 0o755);
  chmodSync(join(deploy, 'rollback.sh'), 0o755);
  copyFileSync(join(deployDir, 'tests', 'fake-docker.sh'), join(bin, 'docker'));
  chmodSync(join(bin, 'docker'), 0o755);
  for (const tool of TOOLS) if (which(tool)) symlinkSync(which(tool), join(sys, tool));
  // the real flock where the system has one (Linux), otherwise the shim (macOS)
  if (which('flock')) symlinkSync(which('flock'), join(sys, 'flock'));
  else {
    copyFileSync(join(deployDir, 'tests', 'flock-shim.sh'), join(bin, 'flock'));
    chmodSync(join(bin, 'flock'), 0o755);
  }
  const envPath = join(deploy, '.env');
  writeFileSync(envPath, [
    `APP_VERSION=${installedVersion}`, 'DB_HOST=postgres', 'DB_USER=install_user', 'DB_NAME=install_db', 'DB_PASSWORD=install-db-password',
    'EMAIL_SETTINGS_ENCRYPTION_KEY=old-encryption-key', 'JWT_SECRET=old-jwt', 'BACKUP_S3_BUCKET=keep-this-bucket', 'BACKUP_S3_SECRET_KEY=keep-this-key', '',
  ].join('\n'), { mode: 0o644 });
  writeFileSync(join(root, 'state', 'up'), '');
  const log = join(root, 'docker.log');
  writeFileSync(log, '');
  const env = { PATH: `${bin}:${sys}`, HOME: root, FAKE_DOCKER_STATE: join(root, 'state'), FAKE_DOCKER_LOG: log, WAIT_STEP_SECONDS: '1' };
  const run = (args, { stdin = '', extra = {}, command = 'restore' } = {}) => new Promise(resolve => {
    const child = spawn(join(deploy, 'manage.sh'), [command, ...args], { env: { ...env, ...extra }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.stderr.on('data', chunk => { out += chunk; });
    child.stdin.end(stdin);
    child.on('close', status => resolve({ status, out }));
  });
  /** An archive in the shape backup-install.sh writes */
  const makeArchive = ({ manifest = { appVersion: installedVersion, lastMigration: '083_x', createdAt: '2026-01-02T03:04:05Z' }, secrets, dump = 'DUMP-FROM-ARCHIVE', uploads = { 'branding/logo.png': 'LOGO' }, name = 'chapp-backup-20260102T030405Z-abc123.tar.gz', raw } = {}) => {
    const src = mkdtempSync(join(root, 'src-'));
    const entries = [];
    if (dump !== null) { writeFileSync(join(src, 'database.dump'), dump); entries.push('database.dump'); }
    if (manifest) { writeFileSync(join(src, 'manifest.json'), JSON.stringify(manifest)); entries.push('manifest.json'); }
    if (secrets !== undefined) { writeFileSync(join(src, 'secrets.env'), secrets, { mode: 0o600 }); entries.push('secrets.env'); }
    for (const [file, text] of Object.entries(uploads)) {
      mkdirSync(dirname(join(src, 'uploads', file)), { recursive: true });
      writeFileSync(join(src, 'uploads', file), text);
    }
    if (Object.keys(uploads).length) entries.push('uploads/.');
    const path = join(root, name);
    if (raw) writeFileSync(path, raw);
    else assert.equal(spawnSync('tar', ['-czf', path, '-C', src, ...entries]).status, 0);
    return path;
  };
  const state = file => join(root, 'state', file);
  return {
    root, deploy, env, run, makeArchive, envPath, state,
    envText: () => readFileSync(envPath, 'utf8'),
    dockerLog: () => readFileSync(log, 'utf8'),
    restoredDump: () => (existsSync(state('restored.dump')) ? readFileSync(state('restored.dump'), 'utf8') : null),
    volume: () => (existsSync(state('volume')) ? readdirSync(state('volume')).sort() : []),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

export async function withSandbox(body, version) {
  const box = sandbox(version);
  try { await body(box); } finally { box.cleanup(); }
}
export const touchedNothing = box => {
  assert.doesNotMatch(box.dockerLog(), / stop |# stage|# swap|pg_restore --clean/);
  assert.equal(box.restoredDump(), null);
};

