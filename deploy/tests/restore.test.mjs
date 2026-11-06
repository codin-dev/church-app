import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { CONFIRM, touchedNothing, withSandbox } from './restore-kit.mjs';

test('refuses without typing the confirmation unless --yes', () => withSandbox(async box => {
  const archive = box.makeArchive();
  for (const stdin of ['', 'da\n', 'restaurare\n']) {
    const refused = await box.run([archive], { stdin });
    assert.equal(refused.status, 1, refused.out);
    assert.match(refused.out, /anulată/);
    touchedNothing(box);
  }
  const typed = await box.run([archive], { stdin: CONFIRM });
  assert.equal(typed.status, 0, typed.out);
  assert.equal(box.restoredDump(), 'DUMP-FROM-ARCHIVE');
  rmSync(box.state('restored.dump'));
  const forced = await box.run([archive, '--yes']);
  assert.equal(forced.status, 0, forced.out);
  assert.equal(box.restoredDump(), 'DUMP-FROM-ARCHIVE');
  assert.match(forced.out, /Restaurarea s-a terminat/);
}));

test('refuses a missing or corrupt archive before stopping anything', () => withSandbox(async box => {
  const missing = await box.run([join(box.root, 'nope.tar.gz'), '--yes']);
  assert.equal(missing.status, 1);
  assert.match(missing.out, /nu există/);
  const corrupt = await box.run([box.makeArchive({ raw: 'this is not a gzip archive', name: 'corrupt.tar.gz' }), '--yes']);
  assert.equal(corrupt.status, 1);
  assert.match(corrupt.out, /nu este o copie de siguranță validă/);
  const noDump = await box.run([box.makeArchive({ dump: null, name: 'nodump.tar.gz' }), '--yes']);
  assert.equal(noDump.status, 1);
  assert.match(noDump.out, /nu este o copie de siguranță validă/);
  touchedNothing(box);
  assert.doesNotMatch(box.dockerLog(), /backup-run/);
}));

test('takes a safety copy first and keeps it if the restore fails', () => withSandbox(async box => {
  const archive = box.makeArchive({ secrets: 'EMAIL_SETTINGS_ENCRYPTION_KEY=new-key\n' });
  const before = box.envText();
  const failed = await box.run([archive, '--yes'], { extra: { FAKE_RESTORE_FAIL: '1' } });
  assert.equal(failed.status, 1, failed.out);
  const log = box.dockerLog();
  assert.ok(log.indexOf('backup-run.js') !== -1 && log.indexOf('backup-run.js') < log.indexOf('stop '), 'the safety copy comes before the stop');
  assert.equal(box.volume().length, 1);
  assert.ok(failed.out.includes(box.volume()[0]), 'the message names the safety copy');
  assert.match(failed.out, /nu au fost schimbate/);
  assert.equal(box.envText(), before, '.env is untouched when the database restore fails');
  assert.equal(existsSync(join(box.deploy, '.env.before-restore')), false);
  assert.ok(log.lastIndexOf('up -d --no-deps backend frontend') > log.indexOf('stop '), 'the application is started again');
}));

test('a failed safety copy stops the restore before anything is stopped', () => withSandbox(async box => {
  const result = await box.run([box.makeArchive(), '--yes'], { extra: { FAKE_BACKUP_FAIL: '1' } });
  assert.equal(result.status, 1);
  assert.match(result.out, /Nu am putut face copia de siguranță/);
  touchedNothing(box);
}));

test('a failed uploads swap keeps the application stopped and names the way back', () => withSandbox(async box => {
  const result = await box.run([box.makeArchive(), '--yes'], { extra: { FAKE_SWAP_FAIL: '1' } });
  assert.equal(result.status, 1);
  assert.match(result.out, /rămâne oprită/);
  assert.match(result.out, /manage\.sh restore chapp-backup-/);
}));

test('secrets from the archive replace those in .env except DB_PASSWORD, DB_USER, DB_NAME and DB_HOST', () => withSandbox(async box => {
  const secrets = [
    "EMAIL_SETTINGS_ENCRYPTION_KEY='it\\'s a key & more #1'", 'JWT_SECRET=new-jwt', 'JWT_REFRESH_SECRET=plain.new_refresh',
    'DB_PASSWORD=archive-db-password', 'DB_USER=archive_user', 'DB_NAME=archive_db', 'DB_HOST=archive-host', 'SMTP_PASSWORD=\'p@ss "x" $1 #1 back\\slash \\n end\'', 'SOMETHING_ELSE=1', '',
  ].join('\n');
  const result = await box.run([box.makeArchive({ secrets }), '--yes']);
  assert.equal(result.status, 0, result.out);
  const lines = box.envText().split('\n');
  assert.ok(lines.includes('DB_PASSWORD=install-db-password'));
  assert.ok(lines.includes('DB_USER=install_user'));
  assert.ok(lines.includes('DB_NAME=install_db'));
  assert.ok(lines.includes('DB_HOST=postgres'));
  assert.ok(lines.includes('BACKUP_S3_BUCKET=keep-this-bucket'));
  assert.ok(lines.includes('BACKUP_S3_SECRET_KEY=keep-this-key'));
  assert.ok(lines.includes('APP_VERSION=1.2.0'));
  assert.ok(lines.includes('JWT_SECRET=new-jwt'));
  assert.ok(lines.includes('JWT_REFRESH_SECRET=plain.new_refresh'));
  assert.equal(lines.filter(l => l.startsWith('EMAIL_SETTINGS_ENCRYPTION_KEY=')).length, 1);
  assert.doesNotMatch(box.envText(), /SOMETHING_ELSE|archive_user|old-encryption-key/);
  // The value is read the same by the shell reader of lib.sh: one literal string
  const read = spawnSync('bash', ['-c', `DEPLOY_DIR=${box.deploy}; . ${box.deploy}/lib.sh; load_env; printf '%s' "$EMAIL_SETTINGS_ENCRYPTION_KEY"`], { env: box.env, encoding: 'utf8' });
  assert.equal(read.stdout, "it's a key & more #1");
  assert.equal(statSync(box.envPath).mode & 0o777, 0o600);
  assert.doesNotMatch(box.dockerLog(), /new-jwt|new-key|install-db-password/);
}));

test('a secret that cannot be written to .env safely is refused before anything is stopped', () => withSandbox(async box => {
  const before = box.envText();
  const result = await box.run([box.makeArchive({ secrets: "JWT_SECRET='a\\'b\"c$d'\n" }), '--yes']);
  assert.equal(result.status, 1);
  assert.match(result.out, /JWT_SECRET/);
  assert.equal(box.envText(), before);
  touchedNothing(box);
}));

test('a secret ending in a backslash is refused, because Compose cannot read it back', () => withSandbox(async box => {
  const result = await box.run([box.makeArchive({ secrets: "JWT_SECRET='ends-with-backslash\\'\n" }), '--yes']);
  assert.equal(result.status, 1);
  assert.match(result.out, /JWT_SECRET/);
  touchedNothing(box);
}));

test('the previous .env is kept as .env.before-restore with mode 600', () => withSandbox(async box => {
  const before = box.envText();
  const result = await box.run([box.makeArchive({ secrets: 'JWT_SECRET=changed\n' }), '--yes']);
  assert.equal(result.status, 0, result.out);
  const kept = join(box.deploy, '.env.before-restore');
  assert.equal(readFileSync(kept, 'utf8'), before);
  assert.equal(statSync(kept).mode & 0o777, 0o600);
}));

test('an archive from a newer version is refused with the version it needs', () => withSandbox(async box => {
  const result = await box.run([box.makeArchive({ manifest: { appVersion: '1.10.0', lastMigration: '090_y', createdAt: 'x' } }), '--yes']);
  assert.equal(result.status, 1);
  assert.match(result.out, /versiunea 1\.10\.0/);
  assert.match(result.out, /instalată versiunea 1\.2\.0/);
  touchedNothing(box);
}));

test('an archive from an older version restores and lets the migrations run', () => withSandbox(async box => {
  const result = await box.run([box.makeArchive({ manifest: { appVersion: '1.0.9', lastMigration: '070_z', createdAt: 'x' } }), '--yes']);
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /migrările bazei de date vor rula/);
  assert.equal(box.restoredDump(), 'DUMP-FROM-ARCHIVE');
}));

test('the uploads are replaced by the archive: old files go, new ones arrive', () => withSandbox(async box => {
  mkdirSync(box.state('uploads'), { recursive: true });
  writeFileSync(box.state('uploads/old.txt'), 'OLD');
  const result = await box.run([box.makeArchive({ uploads: { 'branding/logo.png': 'LOGO', 'documents/a.pdf': 'PDF' } }), '--yes']);
  assert.equal(result.status, 0, result.out);
  assert.equal(readFileSync(box.state('uploads/branding/logo.png'), 'utf8'), 'LOGO');
  assert.equal(readFileSync(box.state('uploads/documents/a.pdf'), 'utf8'), 'PDF');
  assert.equal(existsSync(box.state('uploads/old.txt')), false);
  assert.equal(existsSync(box.state('uploads/.restore-staging')), false);
  assert.match(box.dockerLog(), /run --rm --no-deps -T -u 1001 --entrypoint sh backend/);
}));

test('an archive name from the backups volume works, and the domain in the copy is reported', () => withSandbox(async box => {
  const name = 'chapp-backup-20260102T030405Z-abc123.tar.gz';
  mkdirSync(box.state('volume'), { recursive: true });
  writeFileSync(box.state(`volume/${name}`), 'archive placeholder\n');
  const result = await box.run([name, '--yes'], { extra: { FAKE_DOMAIN: 'church.example.test' } });
  // The fake volume file is not a real archive: it is refused as such, nothing stopped
  assert.equal(result.status, 1);
  assert.match(result.out, /nu este o copie de siguranță validă/);
  const real = box.makeArchive();
  const volumeFile = join(box.state('volume'), name);
  copyFileSync(real, volumeFile);
  const ok = await box.run([name, '--yes'], { extra: { FAKE_DOMAIN: 'church.example.test' } });
  assert.equal(ok.status, 0, ok.out);
  assert.match(ok.out, /Domeniul din copie este church\.example\.test/);
  assert.match(ok.out, /nu schimbă configurarea serverului web/);
}));

test('restore.sh can be sourced: restore_data restores database and uploads only', () => withSandbox(async box => {
  const archive = box.makeArchive({ secrets: 'JWT_SECRET=changed\n' });
  const before = box.envText();
  const script = `set -euo pipefail; export DEPLOY_DIR=${box.deploy}; . ${box.deploy}/restore.sh; type restore_data >/dev/null; restore_data ${archive}; echo RESTORED`;
  const result = spawnSync('bash', ['-c', script], { env: box.env, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /RESTORED/);
  assert.equal(box.restoredDump(), 'DUMP-FROM-ARCHIVE');
  assert.equal(readFileSync(box.state('uploads/branding/logo.png'), 'utf8'), 'LOGO');
  assert.equal(box.envText(), before, 'restore_data leaves .env alone');
  assert.doesNotMatch(box.dockerLog(), /force-recreate|backup-run/);
}));

test('help lists the restore command', () => withSandbox(async box => {
  const help = spawnSync(join(box.deploy, 'manage.sh'), ['help'], { env: box.env, encoding: 'utf8' });
  assert.match(help.stdout, /restore/);
}));

