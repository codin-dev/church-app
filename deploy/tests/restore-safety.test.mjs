import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIRM, touchedNothing, withSandbox } from './restore-kit.mjs';



const at = (box, text) => box.dockerLog().indexOf(text);

test('the safety copy is made with the backend stopped, without pruning', () => withSandbox(async box => {
  writeFileSync(box.state('stopped-backend'), '');
  const result = await box.run([box.makeArchive(), '--yes']);
  assert.equal(result.status, 0, result.out);
  assert.match(box.dockerLog(), /run --rm --no-deps -T -u 1001 --entrypoint node backend dist\/scripts\/backup-run\.js --no-prune/);
  assert.equal(box.volume().length, 1);
  assert.match(result.out, /salvate în copia chapp-backup-/);
}));

test('without a safety copy the restore is refused unless --no-safety-copy is given', () => withSandbox(async box => {
  const archive = box.makeArchive();
  const refused = await box.run([archive, '--yes'], { extra: { FAKE_BACKUP_FAIL: '1' } });
  assert.equal(refused.status, 1);
  assert.match(refused.out, /--no-safety-copy/);
  touchedNothing(box);
  const forced = await box.run([archive, '--yes', '--no-safety-copy'], { extra: { FAKE_BACKUP_FAIL: '1' } });
  assert.equal(forced.status, 0, forced.out);
  assert.doesNotMatch(box.dockerLog().slice(box.dockerLog().indexOf('stop ')), /backup-run/);
  assert.equal(box.restoredDump(), 'DUMP-FROM-ARCHIVE');
}));

/** Archives with entries that must never be extracted */
function craftedArchive(box, kind) {
  const py = `
import tarfile, io, sys
t = tarfile.open(sys.argv[1], 'w:gz')
def add(name, data=b'x', type=tarfile.REGTYPE, link=None):
    i = tarfile.TarInfo(name); i.type = type; i.mode = 0o644
    if link: i.linkname = link
    if type == tarfile.REGTYPE:
        i.size = len(data); t.addfile(i, io.BytesIO(data))
    else: t.addfile(i)
add('database.dump')
kind = sys.argv[2]
if kind == 'dotdot': add('uploads/../../evil.txt')
if kind == 'absolute': add('/tmp/evil-absolute.txt')
if kind == 'toplink': add('uploads', type=tarfile.SYMTYPE, link='/etc')
if kind == 'nestedlink': add('uploads/branding/x', type=tarfile.SYMTYPE, link='/etc/hosts')
if kind == 'hardlink': add('uploads/h', type=tarfile.LNKTYPE, link='database.dump')
if kind == 'fifo': add('uploads/pipe', type=tarfile.FIFOTYPE)
if kind == 'device': add('uploads/dev', type=tarfile.CHRTYPE)
if kind == 'staging': add('uploads/.restore-staging/f')
if kind == 'old': add('uploads/.restore-old/f')
if kind == 'oldstamp': add('uploads/.restore-old.1700000000/f')
if kind == 'uploadsfile': add('uploads')
t.close()
`;
  const path = join(box.root, `${kind}.tar.gz`);
  assert.equal(spawnSync('python3', ['-c', py, path, kind]).status, 0);
  return path;
}

for (const kind of ['dotdot', 'absolute', 'toplink', 'nestedlink', 'hardlink', 'fifo', 'device', 'staging', 'old', 'oldstamp', 'uploadsfile']) {
  test(`an archive with ${kind} entries is refused before anything is stopped`, () => withSandbox(async box => {
    const result = await box.run([craftedArchive(box, kind), '--yes']);
    assert.equal(result.status, 1, result.out);
    assert.match(result.out, /nu este o copie de siguranță validă/);
    touchedNothing(box);
    assert.doesNotMatch(box.dockerLog(), /backup-run/);
  }));
}

test('an archive name is read from the volume while the backend is stopped', () => withSandbox(async box => {
  const name = 'chapp-backup-20260102T030405Z-abc123.tar.gz';
  mkdirSync(box.state('volume'), { recursive: true });
  copyFileSync(box.makeArchive(), box.state(`volume/${name}`));
  writeFileSync(box.state('stopped-backend'), '');
  const result = await box.run([name, '--yes']);
  assert.equal(result.status, 0, result.out);
  assert.match(box.dockerLog(), /--entrypoint cat backend \/app\/backups\/install\/chapp-backup-20260102T030405Z-abc123\.tar\.gz/);
  assert.doesNotMatch(box.dockerLog(), /exec -T -u 1001 backend/);
}));

test('the uploads are staged before the database is replaced and swapped in after it', () => withSandbox(async box => {
  const result = await box.run([box.makeArchive(), '--yes']);
  assert.equal(result.status, 0, result.out);
  const stage = at(box, '# stage'), database = at(box, 'pg_restore --clean'), swap = at(box, '# swap');
  assert.ok(stage !== -1 && stage < database && database < swap, `order stage ${stage} database ${database} swap ${swap}`);
}));

test('a failure while staging the uploads leaves the old files and the old database', () => withSandbox(async box => {
  mkdirSync(box.state('uploads'), { recursive: true });
  writeFileSync(box.state('uploads/old.txt'), 'OLD');
  const result = await box.run([box.makeArchive(), '--yes'], { extra: { FAKE_STAGE_FAIL: '1' } });
  assert.equal(result.status, 1);
  assert.equal(box.restoredDump(), null, 'the database was not touched');
  assert.equal(readFileSync(box.state('uploads/old.txt'), 'utf8'), 'OLD');
  assert.match(result.out, /nu au fost schimbate/);
  assert.ok(box.dockerLog().lastIndexOf('up -d --no-deps backend frontend') > box.dockerLog().indexOf('stop '));
}));

test('a failure of the database restore keeps the old uploads and removes the staging folder', () => withSandbox(async box => {
  mkdirSync(box.state('uploads'), { recursive: true });
  writeFileSync(box.state('uploads/old.txt'), 'OLD');
  const result = await box.run([box.makeArchive(), '--yes'], { extra: { FAKE_RESTORE_FAIL: '1' } });
  assert.equal(result.status, 1);
  assert.equal(readFileSync(box.state('uploads/old.txt'), 'utf8'), 'OLD');
  assert.equal(existsSync(box.state('uploads/.restore-staging')), false);
  assert.match(box.dockerLog(), /# unstage/);
}));

test('the database restore gives the public schema its default owner and usage', () => withSandbox(async box => {
  await box.run([box.makeArchive(), '--yes']);
  assert.match(box.dockerLog(), /pg_database_owner/);
  assert.match(box.dockerLog(), /GRANT USAGE ON SCHEMA public TO PUBLIC/);
}));

test('a failure before any data step does not claim a mixed state and starts the application again', () => withSandbox(async box => {
  const result = await box.run([box.makeArchive(), '--yes'], { extra: { FAKE_STOP_FAIL: '1' } });
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.out, /rămâne oprită|stare mixtă/);
  assert.match(box.dockerLog(), /up -d --no-deps backend frontend/);
}));

test('a failed start after a failed restore is reported as such', () => withSandbox(async box => {
  const result = await box.run([box.makeArchive(), '--yes'], { extra: { FAKE_RESTORE_FAIL: '1', FAKE_UP_BACKEND_FAIL: '1' } });
  assert.equal(result.status, 1);
  assert.match(result.out, /nu a putut fi pornită/);
  assert.doesNotMatch(result.out, /a fost pornită din nou/);
}));

test('when .env cannot be updated the message says the data is restored and what to do', () => withSandbox(async box => {
  writeFileSync(join(box.deploy, '.env.before-restore'), 'x', { mode: 0o400 }); // read-only file in the way: the copy fails
  const result = await box.run([box.makeArchive({ secrets: 'JWT_SECRET=changed\n' }), '--yes']);
  assert.equal(result.status, 1);
  assert.match(result.out, /\.env nu a putut fi actualizat/);
  assert.match(result.out, /repetați/i);
}));

/** Runs restore_data from a script that sources restore.sh, as the update command will. The work folder is in the install folder; TMPDIR is private so anything left there shows too */
const workDir = box => join(box.deploy, '.work');
const workLeft = box => (existsSync(workDir(box)) ? readdirSync(workDir(box)) : []);
function sourced(box, body) {
  const tmp = join(box.root, 'tmp');
  mkdirSync(tmp, { recursive: true });
  const script = `set -euo pipefail; export DEPLOY_DIR=${box.deploy}; . ${box.deploy}/restore.sh; ${body}`;
  const result = spawnSync('bash', ['-c', script], { env: { ...box.env, TMPDIR: tmp }, encoding: 'utf8' });
  return { ...result, leftovers: [...readdirSync(tmp), ...workLeft(box)] };
}

test('restore_data removes its plaintext work files, takes a name, and uses the archive it is given each time', () => withSandbox(async box => {
  const name = 'chapp-backup-20260102T030405Z-abc123.tar.gz';
  mkdirSync(box.state('volume'), { recursive: true });
  copyFileSync(box.makeArchive({ dump: 'SECOND', name: 'second.tar.gz', secrets: 'JWT_SECRET=x\n' }), box.state(`volume/${name}`));
  const first = box.makeArchive({ dump: 'FIRST', name: 'first.tar.gz', secrets: 'JWT_SECRET=x\n' });
  writeFileSync(box.state('stopped-backend'), '');
  const dump = box.state('restored.dump');
  const result = sourced(box, `restore_data ${first}; cat ${dump}; echo; restore_data ${name}; cat ${dump}`);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^FIRST\nSECOND$/);
  assert.deepEqual(result.leftovers, []);
}));

test('restore_data returns an error for a missing archive instead of ending the calling script', () => withSandbox(async box => {
  const result = sourced(box, `restore_data ${join(box.root, 'missing.tar.gz')} || echo "FAILED-BUT-ALIVE"`);
  assert.match(result.stdout, /FAILED-BUT-ALIVE/);
  assert.deepEqual(result.leftovers, []);
}));

// --- fix round 2 ---

test('restore_data with .env missing returns 1, says why, and leaves no plaintext behind', () => withSandbox(async box => {
  const archive = box.makeArchive({ secrets: 'JWT_SECRET=x\n' });
  rmSync(join(box.deploy, '.env'));
  const result = sourced(box, `restore_data ${archive} || echo "FAILED-BUT-ALIVE stage=[$RESTORE_STAGE]"`);
  assert.match(result.stdout, /FAILED-BUT-ALIVE stage=\[\]/);
  assert.match(result.stderr, /\.env/);
  assert.deepEqual(result.leftovers, []);
}));

test('restore_data leaves the caller\'s TERM trap as it was', () => withSandbox(async box => {
  const archive = box.makeArchive();
  const result = sourced(box, `trap 'echo CALLER' TERM; before="$(trap -p TERM)"; restore_data ${archive}; [ "$(trap -p TERM)" = "$before" ] && echo SAME`);
  assert.match(result.stdout, /SAME/);
}));

test('a TERM during the restore removes the plaintext work folder', () => withSandbox(async box => {
  const child = spawn(join(box.deploy, 'manage.sh'), ['restore', box.makeArchive({ secrets: 'JWT_SECRET=x\n' }), '--yes'],
    { env: { ...box.env, FAKE_SLOW: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  const closed = new Promise(resolve => child.on('close', resolve));
  for (let i = 0; i < 100 && workLeft(box).length === 0; i++) await new Promise(r => setTimeout(r, 50));
  assert.ok(workLeft(box).length > 0, 'the work folder exists while the restore runs');
  assert.equal(statSync(workDir(box)).mode & 0o777, 0o700);
  child.kill('SIGTERM');
  await closed;
  assert.deepEqual(workLeft(box), []);
}));

test('names with a leading dash and hidden files survive the swap', () => withSandbox(async box => {
  mkdirSync(box.state('uploads'), { recursive: true });
  writeFileSync(box.state('uploads/-old.txt'), 'OLD');
  writeFileSync(box.state('uploads/.old-hidden'), 'OLD');
  const result = await box.run([box.makeArchive({ uploads: { '-n.txt': 'DASH', '.hidden': 'H', 'a/b.txt': 'B' } }), '--yes']);
  assert.equal(result.status, 0, result.out);
  assert.equal(readFileSync(box.state('uploads/-n.txt'), 'utf8'), 'DASH');
  assert.equal(readFileSync(box.state('uploads/.hidden'), 'utf8'), 'H');
  assert.equal(existsSync(box.state('uploads/-old.txt')), false);
  assert.equal(existsSync(box.state('uploads/.old-hidden')), false);
  assert.deepEqual(readdirSync(box.state('uploads')).filter(n => n.startsWith('.restore')), []);
}));

test('a leftover staging folder from an earlier failed run does not break the next restore', () => withSandbox(async box => {
  mkdirSync(box.state('uploads/.restore-staging'), { recursive: true });
  writeFileSync(box.state('uploads/.restore-staging/junk'), 'J');
  mkdirSync(box.state('uploads/.restore-old'), { recursive: true });
  const result = await box.run([box.makeArchive(), '--yes']);
  assert.equal(result.status, 0, result.out);
  assert.equal(existsSync(box.state('uploads/junk')), false);
  const left = readdirSync(box.state('uploads')).filter(n => n.startsWith('.restore'));
  assert.equal(left.length, 1, 'only the time-stamped copy of the earlier old folder remains');
  assert.match(left[0], /^\.restore-old\.\d+$/);
}));

test('restore_data does not eat the caller\'s stdin', () => withSandbox(async box => {
  const name = 'chapp-backup-20260102T030405Z-abc123.tar.gz';
  mkdirSync(box.state('volume'), { recursive: true });
  copyFileSync(box.makeArchive(), box.state(`volume/${name}`));
  const script = `set -euo pipefail; export DEPLOY_DIR=${box.deploy}; . ${box.deploy}/restore.sh; restore_data ${name}; read -r line; echo "[$line]"`;
  const result = spawnSync('bash', ['-c', script], { env: box.env, encoding: 'utf8', input: 'first\nsecond\n' });
  assert.match(result.stdout, /\[first\]/);
}));

test('a warning from the safety copy is shown', () => withSandbox(async box => {
  const result = await box.run([box.makeArchive(), '--yes'], { extra: { FAKE_BACKUP_WARN: '1' } });
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /symbolic link/);
}));

test('the entrypoint removes only the staging folder and warns about old-file folders', () => {
  const text = readFileSync(join(box_dir(), '..', '..', 'backend', 'docker-entrypoint.sh'), 'utf8');
  assert.match(text, /rm -rf[^\n]*\.restore-staging/);
  assert.doesNotMatch(text, /rm -rf[^\n]*\.restore-old/);
  assert.match(text, /\.restore-old\*/);
  assert.match(text, /WARNING[^\n]*restore-old|restore-old[^\n]*WARNING|Atenție/);
});

test('an existing .restore-old is kept, renamed with a time stamp, when the next restore stages', () => withSandbox(async box => {
  mkdirSync(box.state('uploads/.restore-old'), { recursive: true });
  writeFileSync(box.state('uploads/.restore-old/precious.txt'), 'ONLY COPY');
  const result = await box.run([box.makeArchive(), '--yes']);
  assert.equal(result.status, 0, result.out);
  const kept = readdirSync(box.state('uploads')).filter(n => n.startsWith('.restore-old.'));
  assert.equal(kept.length, 1);
  assert.equal(readFileSync(box.state(`uploads/${kept[0]}/precious.txt`), 'utf8'), 'ONLY COPY');
  assert.equal(existsSync(box.state('uploads/.restore-old')), false);
}));

test('the mixed-state message says where the old files are', () => withSandbox(async box => {
  const result = await box.run([box.makeArchive(), '--yes'], { extra: { FAKE_SWAP_FAIL: '1' } });
  assert.match(result.out, /\.restore-old/);
}));

function box_dir() { return dirname(fileURLToPath(import.meta.url)); }

// --- whole-branch review fixes ---

test('the work folder is on disk inside the install folder, not in TMPDIR, and goes away after use', () => withSandbox(async box => {
  const name = 'chapp-backup-20260102T030405Z-abc123.tar.gz';
  mkdirSync(box.state('volume'), { recursive: true });
  copyFileSync(box.makeArchive({ secrets: 'JWT_SECRET=x\n' }), box.state(`volume/${name}`));
  const tmp = join(box.root, 'tmp');
  mkdirSync(tmp);
  const result = await box.run([name, '--yes'], { extra: { TMPDIR: tmp } });
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(readdirSync(tmp), []);
  assert.equal(existsSync(workDir(box)), false);
  assert.match(box.dockerLog(), /--no-prune/);
}));

test('a safety copy refused because another backup runs says to wait, not to skip the copy', () => withSandbox(async box => {
  const result = await box.run([box.makeArchive(), '--yes'], { extra: { FAKE_BACKUP_BUSY: '1' } });
  assert.equal(result.status, 1);
  assert.match(result.out, /Așteptați/);
  assert.doesNotMatch(result.out, /--no-safety-copy/);
  touchedNothing(box);
}));

test('a safety copy that fails on a full disk says to free space, not to skip the copy', () => withSandbox(async box => {
  const result = await box.run([box.makeArchive(), '--yes'], { extra: { FAKE_BACKUP_FAIL: '1', RESTORE_DISK_KB: '1000' } });
  assert.equal(result.status, 1);
  assert.match(result.out, /spațiu/);
  assert.match(result.out, /df -h/);
  assert.doesNotMatch(result.out, /--no-safety-copy/);
  touchedNothing(box);
}));
