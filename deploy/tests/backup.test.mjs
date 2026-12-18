import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const deployDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = ['bash', 'sh', 'env', 'sed', 'awk', 'tr', 'head', 'tail', 'cat', 'sort', 'mktemp', 'chmod', 'mv', 'rm', 'dirname', 'basename',
  'wc', 'grep', 'mkdir', 'kill', 'sleep', 'date', 'cp', 'perl', 'ls', 'touch', 'cut', 'printf', 'true', 'umask', 'stat'];
const which = name => spawnSync('bash', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();
const S3 = {
  BACKUP_S3_ENDPOINT: 'http://s3.example.test:9000', BACKUP_S3_BUCKET: 'bucket1',
  BACKUP_S3_ACCESS_KEY: 'ACCESSKEY-visible-in-env-only', BACKUP_S3_SECRET_KEY: 'SECRETKEY-visible-in-env-only',
};

/** A copy of the deploy scripts with a fake docker, a fake .env and a running (fake) backend */
function sandbox(envLines = []) {
  const root = mkdtempSync(join(tmpdir(), 'backup-test-'));
  const deploy = join(root, 'deploy');
  const bin = join(root, 'bin');
  const sys = join(root, 'sys');
  for (const dir of [deploy, bin, sys, join(root, 'state')]) mkdirSync(dir);
  for (const name of ['manage.sh', 'backup.sh', 'lib.sh']) copyFileSync(join(deployDir, name), join(deploy, name));
  chmodSync(join(deploy, 'manage.sh'), 0o755);
  chmodSync(join(deploy, 'backup.sh'), 0o755);
  copyFileSync(join(deployDir, 'tests', 'fake-docker.sh'), join(bin, 'docker'));
  chmodSync(join(bin, 'docker'), 0o755);
  for (const tool of TOOLS) if (which(tool)) symlinkSync(which(tool), join(sys, tool));
  // the real flock where the system has one (Linux), otherwise the shim (macOS)
  if (which('flock')) symlinkSync(which('flock'), join(sys, 'flock'));
  else {
    copyFileSync(join(deployDir, 'tests', 'flock-shim.sh'), join(bin, 'flock'));
    chmodSync(join(bin, 'flock'), 0o755);
  }
  writeFileSync(join(deploy, '.env'), ['APP_VERSION=1.0.0', ...envLines, ''].join('\n'));
  writeFileSync(join(root, 'state', 'up'), '');
  const log = join(root, 'docker.log');
  writeFileSync(log, '');
  mkdirSync(join(root, 'cron.d'));
  const env = {
    PATH: `${bin}:${sys}`, HOME: root, FAKE_DOCKER_STATE: join(root, 'state'), FAKE_DOCKER_LOG: log, WAIT_STEP_SECONDS: '1',
    BACKUP_CRON_DIR: join(root, 'cron.d'), BACKUP_LOG_FILE: join(root, 'backup.log'),
  };
  const run = (args, extra = {}) => new Promise(resolve => {
    const child = spawn(join(deploy, 'manage.sh'), ['backup', ...args], { env: { ...env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.stderr.on('data', chunk => { out += chunk; });
    child.on('close', status => resolve({ status, out }));
  });
  const remote = () => { const dir = join(root, 'state', 'remote', 'bucket1', 'church-app-backups'); return existsSync(dir) ? readdirSync(dir).sort() : []; };
  return {
    root, deploy, env, run, remote, cronFile: join(root, 'cron.d', 'church-app-backup'),
    dockerLog: () => readFileSync(log, 'utf8'),
    volume: () => (existsSync(join(root, 'state', 'volume')) ? readdirSync(join(root, 'state', 'volume')).sort() : []),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

async function withSandbox(envLines, body) {
  const box = sandbox(envLines);
  try { await body(box); } finally { box.cleanup(); }
}
const s3Lines = Object.entries(S3).map(([k, v]) => `${k}=${v}`);

test('manage.sh routes to a command, lists them for help and refuses an unknown one', () => withSandbox([], async box => {
  const help = spawnSync(join(box.deploy, 'manage.sh'), ['help'], { env: box.env, encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /backup/);
  const unknown = spawnSync(join(box.deploy, 'manage.sh'), ['nope'], { env: box.env, encoding: 'utf8' });
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /Comandă necunoscută: nope/);
}));

test('without S3 settings it warns that the copy is on the same server', () => withSandbox([], async box => {
  const result = await box.run([]);
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /doar pe acest server/);
  assert.equal(box.volume().length, 1);
  assert.equal(box.remote().length, 0);
  assert.doesNotMatch(box.dockerLog(), /rclone/);
  assert.match(box.dockerLog(), /exec -T -u 1001 backend node dist\/scripts\/backup-run\.js/);
}));

test('with S3 settings it uploads and says so', () => withSandbox(s3Lines, async box => {
  const result = await box.run([]);
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /încărcată în S3 \(bucket bucket1\)/);
  assert.doesNotMatch(result.out, /doar pe acest server/);
  assert.deepEqual(box.remote(), box.volume());
  assert.match(box.dockerLog(), /rclone\/rclone:\d+\.\d+\.\d+ copyto/);
}));

test('S3 keys reach rclone through the environment, not arguments', () => withSandbox(s3Lines, async box => {
  assert.equal((await box.run([])).status, 0);
  const log = box.dockerLog();
  for (const value of [S3.BACKUP_S3_ACCESS_KEY, S3.BACKUP_S3_SECRET_KEY]) assert.equal(log.includes(value), false, `${value} is in the docker arguments`);
  const seen = readFileSync(join(box.root, 'state', 'rclone-env'), 'utf8');
  assert.match(seen, new RegExp(`RCLONE_CONFIG_S3_ACCESS_KEY_ID=${S3.BACKUP_S3_ACCESS_KEY}`));
  assert.match(seen, new RegExp(`RCLONE_CONFIG_S3_SECRET_ACCESS_KEY=${S3.BACKUP_S3_SECRET_KEY}`));
}));

test('rclone reads the archive from the backups volume, read-only, and no copy is made on the host', () => withSandbox(s3Lines, async box => {
  const tmp = join(box.root, 'tmp');
  mkdirSync(tmp);
  const result = await box.run([], { TMPDIR: tmp });
  assert.equal(result.status, 0, result.out);
  const file = box.volume()[0];
  assert.ok(box.dockerLog().split('\n').some(line =>
    /-v church-app_backups:\/data:ro .*copyto /.test(line) && line.split(/\s+/).includes(`/data/install/${file}`)));
  assert.doesNotMatch(box.dockerLog(), /exec .* cat /);
  assert.deepEqual(readdirSync(tmp), []);
  assert.equal(existsSync(join(box.deploy, '.work')), false);
}));

test('a failed upload keeps the local archive and exits non-zero', () => withSandbox(s3Lines, async box => {
  const result = await box.run([], { FAKE_RCLONE_FAIL: '1' });
  assert.notEqual(result.status, 0);
  assert.match(result.out, /Încărcarea în S3 a eșuat/);
  assert.equal(box.volume().length, 1);
  assert.equal(box.remote().length, 0);
}));

test('a failed backup exits non-zero and uploads nothing', () => withSandbox(s3Lines, async box => {
  const result = await box.run([], { FAKE_BACKUP_FAIL: '1' });
  assert.notEqual(result.status, 0);
  assert.match(result.out, /Copia de siguranță a eșuat/);
  assert.equal(box.remote().length, 0);
}));

test('half of the S3 settings is refused before anything runs', () => withSandbox(['BACKUP_S3_BUCKET=bucket1'], async box => {
  const result = await box.run([]);
  assert.notEqual(result.status, 0);
  assert.match(result.out, /BACKUP_S3_ENDPOINT lipsește/);
  assert.equal(box.volume().length, 0);
}));

test('keeps the newest BACKUP_KEEP archives and never deletes the one just made', () => withSandbox([...s3Lines, 'BACKUP_KEEP=3'], async box => {
  const dir = join(box.root, 'state', 'remote', 'bucket1', 'church-app-backups');
  mkdirSync(dir, { recursive: true });
  // an older archive sits in the bucket, plus a file that is not ours
  for (const name of ['chapp-backup-20240101T000000Z-aaa.tar.gz', 'chapp-backup-20240102T000000Z-aaa.tar.gz', 'other-file.txt']) writeFileSync(join(dir, name), 'x');
  for (let i = 0; i < 9; i++) assert.equal((await box.run([])).status, 0);
  const kept = box.remote();
  assert.equal(kept.filter(n => n.startsWith('chapp-backup-')).length, 3);
  assert.ok(kept.includes('other-file.txt'));
  const newest = box.volume().sort().at(-1);
  assert.ok(kept.includes(newest), 'the archive just made was deleted');
  assert.ok(!kept.includes('chapp-backup-20240101T000000Z-aaa.tar.gz'));
}));

test('a second backup while one runs is refused, and the refusal is logged with the time', () => withSandbox([], async box => {
  const holder = spawn('bash', ['-c', 'exec 9>"$1/.lock"; flock -n 9 && sleep 20', 'x', box.deploy], { env: box.env, stdio: 'ignore' });
  try {
    await new Promise(r => setTimeout(r, 600));
    const result = await box.run(['run', '--cron']);
    assert.notEqual(result.status, 0);
    assert.match(result.out, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} Altă operație rulează deja/);
    assert.equal(box.volume().length, 0);
    assert.equal(box.dockerLog().includes('backup-run'), false);
  } finally { holder.kill(); }
}));

test('schedule writes one cron entry and running it twice leaves one', () => withSandbox([], async box => {
  assert.equal((await box.run(['schedule', '04:30'])).status, 0);
  assert.equal((await box.run(['schedule', '05:15'])).status, 0);
  assert.deepEqual(readdirSync(join(box.root, 'cron.d')), ['church-app-backup']);
  const text = readFileSync(box.cronFile, 'utf8');
  const entries = text.split('\n').filter(line => /^\d/.test(line));
  assert.equal(entries.length, 1);
  assert.equal(entries[0], `15 5 * * * root CHURCH_PROJECT=church-app ${box.deploy}/manage.sh backup run --cron >> ${box.env.BACKUP_LOG_FILE} 2>&1`);
  assert.match(text, /^PATH=.*\/usr\/bin/m);
  assert.equal(statSync(box.cronFile).mode & 0o777, 0o644);
}));

test('schedule defaults to 03:00 and rejects a bad time without writing anything', () => withSandbox([], async box => {
  assert.equal((await box.run(['schedule'])).status, 0);
  assert.match(readFileSync(box.cronFile, 'utf8'), /^0 3 \* \* \* root /m);
  rmSync(box.cronFile);
  for (const bad of ['25:00', '3pm', '12:60', '03:00; rm -rf /']) {
    const result = await box.run(['schedule', bad]);
    assert.notEqual(result.status, 0, bad);
    assert.match(result.out, /HH:MM/);
  }
  assert.deepEqual(readdirSync(join(box.root, 'cron.d')), []);
}));

test('unschedule removes it', () => withSandbox([], async box => {
  await box.run(['schedule', '04:30']);
  const first = await box.run(['unschedule']);
  assert.equal(first.status, 0);
  assert.equal(existsSync(box.cronFile), false);
  const second = await box.run(['unschedule']);
  assert.equal(second.status, 0);
  assert.match(second.out, /Nu există nicio programare/);
}));

test('a scheduled run writes timestamped lines and works without a terminal', () => withSandbox([], async box => {
  const result = await box.run(['run', '--cron']);
  assert.equal(result.status, 0, result.out);
  for (const line of result.out.trim().split('\n')) assert.match(line, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} /);
}));

test('list shows the archives on the server and in the bucket', () => withSandbox(s3Lines, async box => {
  await box.run([]);
  const result = await box.run(['list']);
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /Pe acest server:\n  chapp-backup-/);
  assert.match(result.out, /În S3 \(bucket bucket1\):\n  chapp-backup-/);
}));

test('a failed upload keeps the reason from rclone in the output and hides the keys', () => withSandbox(s3Lines, async box => {
  const result = await box.run([], { FAKE_RCLONE_FAIL: '1', FAKE_RCLONE_LEAK: '1' });
  assert.notEqual(result.status, 0);
  assert.match(result.out, /connection refused/);
  assert.equal(result.out.includes(S3.BACKUP_S3_SECRET_KEY), false);
  assert.equal(result.out.includes(S3.BACKUP_S3_ACCESS_KEY), false);
}));

test('rclone is told not to create or check the bucket, and gets the optional region', () => withSandbox([...s3Lines, 'BACKUP_S3_REGION=eu-central-1'], async box => {
  assert.equal((await box.run([])).status, 0);
  const seen = readFileSync(join(box.root, 'state', 'rclone-env'), 'utf8');
  assert.match(seen, /RCLONE_CONFIG_S3_NO_CHECK_BUCKET=true/);
  assert.match(seen, /RCLONE_CONFIG_S3_REGION=eu-central-1/);
}));

test('without a region none is passed', () => withSandbox(s3Lines, async box => {
  assert.equal((await box.run([])).status, 0);
  assert.doesNotMatch(readFileSync(join(box.root, 'state', 'rclone-env'), 'utf8'), /REGION/);
}));

test('docker missing gives a clear message, and schedule writes the docker folder into the cron PATH', () => withSandbox([], async box => {
  // the same tools, flock included, but no docker
  const lockOnly = join(box.root, 'lock-only');
  mkdirSync(lockOnly);
  copyFileSync(which('flock') || join(deployDir, 'tests', 'flock-shim.sh'), join(lockOnly, 'flock'));
  chmodSync(join(lockOnly, 'flock'), 0o755);
  const noDocker = await box.run([], { PATH: `${lockOnly}:${join(box.root, 'sys')}` });
  assert.notEqual(noDocker.status, 0);
  assert.match(noDocker.out, /Docker nu este instalat/);
  assert.equal((await box.run(['schedule'])).status, 0);
  assert.match(readFileSync(box.cronFile, 'utf8'), new RegExp(`^PATH=${join(box.root, 'bin')}:`, 'm'));
  rmSync(box.cronFile);
  const none = await box.run(['schedule'], { PATH: join(box.root, 'sys') });
  assert.notEqual(none.status, 0);
  assert.equal(existsSync(box.cronFile), false);
}));

test('BACKUP_KEEP=00, 0, 007 and 2.5 fall back to 7 and never empty the bucket', () => withSandbox(s3Lines, async box => {
  const dir = join(box.root, 'state', 'remote', 'bucket1', 'church-app-backups');
  mkdirSync(dir, { recursive: true });
  for (let i = 1; i <= 9; i++) writeFileSync(join(dir, `chapp-backup-2024010${i}T000000Z-aaa.tar.gz`), 'x');
  for (const keep of ['00', '0', '007', '2.5']) {
    writeFileSync(join(box.deploy, '.env'), readFileSync(join(box.deploy, '.env'), 'utf8').replace(/^BACKUP_KEEP=.*\n/m, '') + `BACKUP_KEEP=${keep}\n`);
    const result = await box.run([]);
    assert.equal(result.status, 0, result.out);
    assert.equal(box.remote().length, 7, `BACKUP_KEEP=${keep}`);
  }
}));

test('a failed delete or listing in the bucket warns but the run still succeeds', () => withSandbox([...s3Lines, 'BACKUP_KEEP=2'], async box => {
  const dir = join(box.root, 'state', 'remote', 'bucket1', 'church-app-backups');
  mkdirSync(dir, { recursive: true });
  for (let i = 1; i <= 4; i++) writeFileSync(join(dir, `chapp-backup-2024010${i}T000000Z-aaa.tar.gz`), 'x');
  const del = await box.run([], { FAKE_RCLONE_FAIL_OP: 'deletefile' });
  assert.equal(del.status, 0, del.out);
  assert.match(del.out, /nu a putut fi ștearsă din S3/);
  assert.match(del.out, /încărcată în S3/);
  const list = await box.run([], { FAKE_RCLONE_FAIL_OP: 'lsf' });
  assert.equal(list.status, 0, list.out);
  assert.match(list.out, /lista din S3 nu a putut fi citită/);
}));

test('S3 settings with $, & and quotes are read as plain data', () => withSandbox([], async box => {
  const access = 'AK$HOME&x;y';
  const secret = "s$ecret&with'quote\"and space";
  writeFileSync(join(box.deploy, '.env'), ['APP_VERSION=1.0.0', ...Object.entries({ ...S3, BACKUP_S3_ACCESS_KEY: access, BACKUP_S3_SECRET_KEY: secret }).map(([k, v]) => `${k}=${v}`), ''].join('\n'));
  const result = await box.run([]);
  assert.equal(result.status, 0, result.out);
  const seen = readFileSync(join(box.root, 'state', 'rclone-env'), 'utf8');
  assert.ok(seen.includes(`RCLONE_CONFIG_S3_ACCESS_KEY_ID=${access}\n`), seen);
  assert.ok(seen.includes(`RCLONE_CONFIG_S3_SECRET_ACCESS_KEY=${secret}\n`), seen);
}));

// ---- whole-branch review fixes ----

test('list works while the backend is stopped', () => withSandbox([], async box => {
  await box.run([]);
  writeFileSync(join(box.root, 'state', 'stopped-backend'), '');
  const result = await box.run(['list']);
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /Pe acest server:\n  chapp-backup-/);
}));

test('list fails loudly in Romanian when the archives cannot be read', () => withSandbox([], async box => {
  await box.run([]);
  const result = await box.run(['list'], { FAKE_LIST_FAIL: '1' });
  assert.notEqual(result.status, 0);
  assert.match(result.out, /Nu am putut citi lista copiilor/);
}));
