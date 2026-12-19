import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { deployDir, withSandbox } from './restore-kit.mjs';

const REGISTRY = 'registry.test/acme';
const registryMode = (box, target = '1.3.0') => {
  writeFileSync(box.envPath, `${box.envText()}REGISTRY=${REGISTRY}\n`);
  writeFileSync(join(box.deploy, 'release.env'), `REGISTRY=${REGISTRY}\nAPP_VERSION=${target}\n`);
};
const update = (box, args = [], extra = {}) => box.run(args, { command: 'update', extra: { UPDATE_DISK_KB: '99999999', ...extra } });
const rollback = (box, args = [], extra = {}) => box.run(args, { command: 'rollback', extra });
const version = box => /^APP_VERSION=(.*)$/m.exec(box.envText())[1];
const running = box => readFileSync(box.state('running-version'), 'utf8');
const stateFile = box => join(box.deploy, '.update-state');
const stopped = box => /compose.* stop |^stop /m.test(box.dockerLog());

test('a failed pull changes nothing and leaves the app running', () => withSandbox(async box => {
  registryMode(box);
  const before = box.envText();
  const result = await update(box, [], { FAKE_PULL_FAIL: '1' });
  assert.equal(result.status, 1, result.out);
  assert.match(result.out, /descărc/i);
  assert.equal(box.envText(), before);
  assert.equal(stopped(box), false);
  assert.equal(existsSync(stateFile(box)), false);
}));

test('too little disk stops before maintenance', () => withSandbox(async box => {
  registryMode(box);
  const result = await update(box, [], { UPDATE_DISK_KB: '1000' });
  assert.equal(result.status, 1, result.out);
  assert.match(result.out, /spațiu/i);
  assert.doesNotMatch(box.dockerLog(), /pull /);
  assert.equal(stopped(box), false);
}));

test('a failed backup restarts the same version and exits 1', () => withSandbox(async box => {
  registryMode(box);
  const result = await update(box, [], { FAKE_BACKUP_FAIL: '1' });
  assert.equal(result.status, 1, result.out);
  assert.match(result.out, /copia de siguranță/i);
  assert.equal(version(box), '1.2.0');
  assert.equal(running(box), '1.2.0');
  assert.equal(existsSync(stateFile(box)), false);
}));

test('a bad health check after the new version restores the backup and the old images and exits 2', () => withSandbox(async box => {
  registryMode(box);
  const result = await update(box, [], { FAKE_UNHEALTHY_VERSION: '1.3.0', UPDATE_HEALTH_SECONDS: '2' });
  assert.equal(result.status, 2, result.out);
  assert.equal(version(box), '1.2.0');
  assert.equal(running(box), '1.2.0');
  assert.ok(box.restoredDump() !== null, 'the database was restored');
  assert.equal(existsSync(stateFile(box)), false);
  assert.match(box.dockerLog(), /backup-run\.js --pre-update/);
  assert.doesNotMatch(box.dockerLog(), /\brmi\b|image rm|image prune/);
  assert.match(result.out, /1\.2\.0/);
  assert.equal(box.volume().length, 1, 'the copy stays');
}));

test('a failed rollback exits 3, keeps the backup and prints what to do', () => withSandbox(async box => {
  registryMode(box);
  const result = await update(box, [], { FAKE_UNHEALTHY_VERSION: '1.3.0', UPDATE_HEALTH_SECONDS: '2', FAKE_RESTORE_FAIL: '1' });
  assert.equal(result.status, 3, result.out);
  assert.equal(box.volume().length, 1);
  assert.ok(result.out.includes(box.volume()[0]), result.out);
  assert.match(result.out, /manage\.sh rollback/);
  assert.equal(existsSync(stateFile(box)), true);
  // the printed instruction works once the cause is gone
  const retry = await rollback(box, ['--yes']);
  assert.equal(retry.status, 0, retry.out);
  assert.equal(running(box), '1.2.0');
  assert.equal(existsSync(stateFile(box)), false);
}));

test('an older version is refused unless --allow-downgrade', () => withSandbox(async box => {
  registryMode(box, '1.1.0');
  const refused = await update(box);
  assert.equal(refused.status, 1, refused.out);
  assert.match(refused.out, /--allow-downgrade/);
  assert.equal(stopped(box), false);
  const allowed = await update(box, ['--allow-downgrade']);
  assert.equal(allowed.status, 0, allowed.out);
  assert.equal(version(box), '1.1.0');
}));

test('a second update while one runs is refused', () => withSandbox(async box => {
  registryMode(box);
  const first = update(box, [], { FAKE_PULL_SLEEP: '3' });
  await new Promise(resolve => setTimeout(resolve, 1200));
  const second = await update(box);
  assert.equal(second.status, 1, second.out);
  assert.match(second.out, /Altă operație/);
  assert.equal((await first).status, 0);
}));

test('success records the previous version for rollback and leaves APP_VERSION on the new one', () => withSandbox(async box => {
  registryMode(box);
  const result = await update(box);
  assert.equal(result.status, 0, result.out);
  assert.equal(version(box), '1.3.0');
  assert.equal(running(box), '1.3.0');
  const state = readFileSync(stateFile(box), 'utf8');
  assert.match(state, /^STATE=done$/m);
  assert.match(state, /^FROM=1\.2\.0$/m);
  assert.ok(state.includes(`BACKUP=${box.volume()[0]}`));
  assert.match(box.dockerLog(), /pull -q registry\.test\/acme\/church-app-backend:1\.3\.0/);
  // other settings are untouched
  assert.match(box.envText(), /JWT_SECRET=old-jwt/);
  // rollback goes back to the old version with the copy
  const back = await rollback(box, ['--yes']);
  assert.equal(back.status, 0, back.out);
  assert.equal(version(box), '1.2.0');
  assert.equal(running(box), '1.2.0');
  assert.ok(box.restoredDump() !== null);
  const again = await rollback(box, ['--yes']);
  assert.equal(again.status, 1);
}));

test('rollback asks for confirmation', () => withSandbox(async box => {
  registryMode(box);
  assert.equal((await update(box)).status, 0);
  const refused = await rollback(box, [], { });
  assert.equal(refused.status, 1, refused.out);
  assert.equal(version(box), '1.3.0');
}));

test('an interrupted update is reported by the next run, which points to rollback', () => withSandbox(async box => {
  registryMode(box);
  writeFileSync(stateFile(box), 'STATE=running\nFROM=1.2.0\nTO=1.3.0\nBACKUP=\n');
  const result = await update(box);
  assert.equal(result.status, 1, result.out);
  assert.match(result.out, /întreruptă/);
  assert.match(result.out, /manage\.sh rollback/);
  // before the copy was made nothing changed: rollback only starts the old version again
  const back = await rollback(box, ['--yes']);
  assert.equal(back.status, 0, back.out);
  assert.equal(running(box), '1.2.0');
  assert.equal(box.restoredDump(), null);
}));

test('an update from source requires a clean git tree', () => withSandbox(async box => {
  writeFileSync(box.envPath, `${box.envText()}COMPOSE_FILE=compose.yml:compose.source.yml\n`);
  mkdirSync(join(box.root, 'backend')); mkdirSync(join(box.root, 'frontend'));
  writeFileSync(join(box.root, 'backend', 'a.txt'), 'one');
  const scripts = join(box.root, 'backend', 'scripts');
  mkdirSync(scripts);
  writeFileSync(join(scripts, 'prepare-geodata.sh'), 'echo "# prepare-geodata" >> "$FAKE_DOCKER_LOG"\n');
  const git = (...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-C', box.root, ...args], { encoding: 'utf8', env: { ...process.env, HOME: box.root } });
  git('init', '-q'); git('add', 'backend'); git('commit', '-qm', 'first');
  writeFileSync(join(box.root, 'backend', 'a.txt'), 'two');
  const dirty = await update(box);
  assert.equal(dirty.status, 1, dirty.out);
  assert.match(dirty.out, /modificări/);
  assert.equal(stopped(box), false);
  git('commit', '-qam', 'second');
  const sha = git('rev-parse', '--short', 'HEAD').stdout.trim();
  const clean = await update(box);
  assert.equal(clean.status, 0, clean.out);
  assert.equal(version(box), `source-${sha}`);
  assert.match(box.dockerLog(), new RegExp(`# prepare-geodata\nbuild -t local/church-app-backend:source-${sha} --build-arg REQUIRE_GEODATA=1 `));
  assert.doesNotMatch(box.dockerLog(), /pull /);
}));

test('the update and rollback commands are listed by manage.sh', () => withSandbox(async box => {
  const help = await box.run([], { command: 'help' });
  assert.match(help.out, /update /);
  assert.match(help.out, /rollback /);
}));

test('a killed update leaves a marker, and the next run reports it', () => withSandbox(async box => {
  registryMode(box);
  const child = spawn(join(box.deploy, 'manage.sh'), ['update'], { env: { ...box.env, UPDATE_DISK_KB: '99999999', FAKE_BACKUP_SLEEP: '5' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', c => { out += c; }); child.stderr.on('data', c => { out += c; });
  const closed = new Promise(resolve => child.on('close', status => resolve(status)));
  await new Promise(resolve => setTimeout(resolve, 2000));
  child.kill('SIGTERM');
  assert.equal(await closed, 130, out);
  assert.match(out, /întreruptă/);
  assert.match(readFileSync(stateFile(box), 'utf8'), /^STATE=running$/m);
  const next = await update(box);
  assert.equal(next.status, 1);
  assert.match(next.out, /manage\.sh rollback/);
}));

// ---- fix round 1 ----
import { chmodSync } from 'node:fs';
const setRelease = (box, target) => writeFileSync(join(box.deploy, 'release.env'), `REGISTRY=${REGISTRY}\nAPP_VERSION=${target}\n`);

test('the copy before an update has its own name, which retention does not match, and is kept in the list', () => withSandbox(async box => {
  registryMode(box);
  assert.equal((await update(box)).status, 0);
  assert.match(box.volume()[0], /^chapp-preupdate-/);
  assert.match(box.dockerLog(), /backup-run\.js --pre-update/);
  assert.match(readFileSync(stateFile(box), 'utf8'), /BACKUP=chapp-preupdate-/);
  const list = await box.run(['list'], { command: 'backup' });
  assert.match(list.out, /chapp-preupdate-/);
}));

test('the rollback is refused, with the state kept, when the copy is gone', () => withSandbox(async box => {
  registryMode(box);
  assert.equal((await update(box)).status, 0);
  rmSync(join(box.state('volume'), box.volume()[0]));
  const before = box.envText();
  const logged = box.dockerLog().length;
  const result = await rollback(box, ['--yes']);
  assert.equal(result.status, 1, result.out);
  assert.match(result.out, /nu mai există/);
  // The version first: restore starts the version of .env and runs its migrations
  assert.match(result.out, /apoi puneți întâi APP_VERSION=\S+ în \.env, abia apoi rulați manage\.sh restore <copie>/);
  assert.equal(box.envText(), before);
  assert.match(readFileSync(stateFile(box), 'utf8'), /^STATE=done$/m);
  assert.doesNotMatch(box.dockerLog().slice(logged), / stop |up -d/);
}));

test('a state file with a strange copy name is refused', () => withSandbox(async box => {
  registryMode(box);
  writeFileSync(stateFile(box), 'STATE=done\nFROM=1.2.0\nTO=1.3.0\nBACKUP=../../etc/passwd\n');
  const result = await rollback(box, ['--yes']);
  assert.equal(result.status, 1, result.out);
}));

test('the exit 3 message names the copy only after checking that it exists', () => withSandbox(async box => {
  registryMode(box);
  const result = await update(box, [], { FAKE_UNHEALTHY_VERSION: '1.3.0', UPDATE_HEALTH_SECONDS: '2', FAKE_RESTORE_FAIL: '1' });
  assert.equal(result.status, 3);
  assert.match(result.out, /este păstrată/);
}));

test('too little room for the restore after the copy stops before the new version starts', () => withSandbox(async box => {
  registryMode(box);
  const result = await update(box, [], { UPDATE_DISK_KB: '4000000', FAKE_ARCHIVE_SIZE: '2000000000' });
  assert.equal(result.status, 1, result.out);
  assert.match(result.out, /spațiu/);
  assert.equal(version(box), '1.2.0');
  assert.equal(running(box), '1.2.0');
  assert.equal(existsSync(stateFile(box)), false);
}));

test('a failed write of the new version exits 1 with the old version running', () => withSandbox(async box => {
  registryMode(box);
  const result = await update(box, [], { FAKE_LOCK_DEPLOY: '1' });
  chmodSync(box.deploy, 0o755);
  assert.equal(result.status, 1, result.out);
  assert.match(result.out, /df -h/);
  assert.equal(version(box), '1.2.0');
  assert.equal(running(box), '1.2.0');
}));

test('a dead frontend after the new version counts as a failed update', () => withSandbox(async box => {
  registryMode(box);
  const result = await update(box, [], { FAKE_UNHEALTHY_FRONTEND_VERSION: '1.3.0', UPDATE_HEALTH_SECONDS: '2' });
  assert.equal(result.status, 2, result.out);
  assert.equal(running(box), '1.2.0');
  assert.equal(version(box), '1.2.0');
}));

test('when the old version cannot be started after a failed backup the exit is 3 and the message says so', () => withSandbox(async box => {
  registryMode(box);
  const result = await update(box, [], { FAKE_BACKUP_FAIL: '1', FAKE_UP_BACKEND_FAIL: '1' });
  assert.equal(result.status, 3, result.out);
  assert.match(result.out, /nu a putut fi pornită/);
  assert.doesNotMatch(result.out, /Nu s-a schimbat nimic/);
}));

test('when the old version starts but is not healthy after a failed backup the exit is 3', () => withSandbox(async box => {
  registryMode(box);
  const result = await update(box, [], { FAKE_BACKUP_FAIL: '1', FAKE_UNHEALTHY_VERSION: '1.2.0', UPDATE_HEALTH_SECONDS: '2' });
  assert.equal(result.status, 3, result.out);
}));

test('an earlier copy goes after the next successful update, and stays when the next update fails', () => withSandbox(async box => {
  registryMode(box);
  assert.equal((await update(box)).status, 0);
  const first = box.volume()[0];
  setRelease(box, '1.4.0');
  const failed = await update(box, [], { FAKE_UNHEALTHY_VERSION: '1.4.0', UPDATE_HEALTH_SECONDS: '2' });
  assert.equal(failed.status, 2, failed.out);
  assert.ok(box.volume().includes(first), 'the first copy is still there');
  // the option to go back from 1.3.0 to 1.2.0 is still there
  assert.match(readFileSync(stateFile(box), 'utf8'), new RegExp(`FROM=1\\.2\\.0[\\s\\S]*BACKUP=${first}`));
  const ok = await update(box);
  assert.equal(ok.status, 0, ok.out);
  assert.equal(box.volume().includes(first), false);
  assert.equal(box.volume().length, 1);
  assert.match(ok.out, /nu mai este posibilă/);
}));

test('restore warns when an update did not finish', () => withSandbox(async box => {
  writeFileSync(stateFile(box), 'STATE=running\nFROM=1.2.0\nTO=1.3.0\nBACKUP=\n');
  const result = await box.run([box.makeArchive(), '--yes']);
  assert.match(result.out, /actualizare/);
  assert.match(result.out, /manage\.sh rollback/);
}));

test('the frontend has a health check in compose.yml', () => {
  const text = readFileSync(join(deployDir, 'compose.yml'), 'utf8');
  const frontend = text.slice(text.indexOf('  frontend:'));
  assert.match(frontend.slice(0, frontend.indexOf('\n  caddy') > 0 ? frontend.indexOf('\n  caddy') : undefined), /healthcheck:/);
});

test('a placeholder release.env counts as missing and changes nothing', () => withSandbox(async box => {
  writeFileSync(box.envPath, `${box.envText()}REGISTRY=${REGISTRY}\n`);
  writeFileSync(join(box.deploy, 'release.env'), 'REGISTRY=<registry>\nAPP_VERSION=<version>\n');
  const noVersion = await update(box);
  assert.equal(noVersion.status, 1, noVersion.out);
  assert.doesNotMatch(noVersion.out, /--from-source/);
  assert.match(noVersion.out, /etichet/);
  writeFileSync(box.envPath, box.envText().replace(`REGISTRY=${REGISTRY}`, 'REGISTRY=<registry>'));
  const before = box.envText();
  const withVersion = await update(box, ['1.3.0']);
  assert.equal(withVersion.status, 1, withVersion.out);
  assert.match(withVersion.out, /etichet/);
  assert.equal(box.envText(), before);
  assert.doesNotMatch(box.dockerLog(), /pull /);
}));

// ---- whole-branch review fixes ----

test('an exit 3 with the data unchanged records that, and rollback afterwards refuses instead of restoring an older copy', () => withSandbox(async box => {
  registryMode(box);
  assert.equal((await update(box)).status, 0);
  setRelease(box, '1.4.0');
  const failed = await update(box, [], { FAKE_BACKUP_FAIL: '1', FAKE_UP_BACKEND_FAIL: '1' });
  assert.equal(failed.status, 3, failed.out);
  assert.match(failed.out, /nu rulați manage\.sh rollback/i);
  assert.match(readFileSync(stateFile(box), 'utf8'), /^STATE=unchanged$/m);
  const logged = box.dockerLog().length;
  const back = await rollback(box, ['--yes']);
  assert.equal(back.status, 1, back.out);
  assert.match(back.out, /nu a schimbat datele/);
  assert.equal(box.restoredDump(), null, 'no archive was restored');
  assert.equal(version(box), '1.3.0');
  assert.doesNotMatch(box.dockerLog().slice(logged), / stop |up -d/);
  // a new update is still allowed
  const again = await update(box);
  assert.equal(again.status, 0, again.out);
  assert.equal(version(box), '1.4.0');
}));

test('the restore-space check measures the work folder inside the install folder and names it', () => withSandbox(async box => {
  registryMode(box);
  const result = await update(box, [], { UPDATE_DISK_KB: '4000000', UPDATE_WORK_DISK_KB: '1000', FAKE_ARCHIVE_SIZE: '20000000' });
  assert.equal(result.status, 1, result.out);
  assert.ok(result.out.includes(join(box.deploy, '.work')), result.out);
  // the sandbox itself lives under /tmp on Linux: only a mention outside it would be the system temp folder
  assert.doesNotMatch(result.out.split(box.root).join(''), /\/tmp/);
}));

// ---- final review: Postgres major guard ----

const withCompose = box => copyFileSync(join(deployDir, 'compose.yml'), join(box.deploy, 'compose.yml'));

test('a database made by Postgres 15 with a compose file on 17 is refused before anything stops', () => withSandbox(async box => {
  registryMode(box);
  withCompose(box);
  const before = box.envText();
  const result = await update(box, [], { FAKE_PG_VERSION: '15' });
  assert.equal(result.status, 1, result.out);
  assert.match(result.out, /PostgreSQL 17/);
  assert.match(result.out, /PostgreSQL 15/);
  assert.match(result.out, /Nu am schimbat nimic/);
  assert.match(result.out, /docs\/guide\/backup-restore\.md/);
  assert.equal(stopped(box), false);
  assert.doesNotMatch(box.dockerLog(), /pull |up -d|backup-run/);
  assert.equal(box.envText(), before);
  assert.equal(existsSync(stateFile(box)), false);
}));

test('a database made by Postgres 17 with a compose file on 17 updates', () => withSandbox(async box => {
  registryMode(box);
  withCompose(box);
  const result = await update(box, [], { FAKE_PG_VERSION: '17' });
  assert.equal(result.status, 0, result.out);
  assert.match(box.dockerLog(), /exec -T postgres cat \/var\/lib\/postgresql\/data\/PG_VERSION/);
  assert.equal(version(box), '1.3.0');
}));
