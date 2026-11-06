import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'backend', 'scripts', 'backup-install.sh');

function run(withLink, withStaging = false) {
  const root = mkdtempSync(join(tmpdir(), 'backup-install-test-'));
  try {
    const bin = join(root, 'bin');
    mkdirSync(bin);
    // A pg_dump that only writes the file it is asked for
    writeFileSync(join(bin, 'pg_dump'), '#!/bin/sh\nfor a in "$@"; do case "$a" in --file=*) echo dump > "${a#--file=}" ;; esac; done\n');
    chmodSync(join(bin, 'pg_dump'), 0o755);
    const uploads = join(root, 'uploads');
    mkdirSync(join(uploads, 'branding'), { recursive: true });
    writeFileSync(join(uploads, 'branding', 'a.png'), 'x');
    if (withStaging) { mkdirSync(join(uploads, '.restore-staging')); writeFileSync(join(uploads, '.restore-staging', 'junk'), 'j'); mkdirSync(join(uploads, '.restore-old')); mkdirSync(join(uploads, '.restore-old.1700000000')); writeFileSync(join(uploads, '.restore-old.1700000000', 'k'), 'k'); }
    if (withLink) symlinkSync('/etc/hosts', join(uploads, 'branding', 'link.png'));
    // in production the script runs under the image's busybox sh, which knows pipefail; Debian/Ubuntu sh (dash) does not, so the test uses bash
    const result = spawnSync('bash', [script], {
      env: { PATH: `${bin}:${process.env.PATH}`, BACKUP_DIR: join(root, 'out'), UPLOADS_DIR: uploads, PG_TOOLS_DIR: join(root, 'none') }, encoding: 'utf8',
    });
    if (result.status === 0 && withStaging) {
      const list = spawnSync('tar', ['-tzf', join(root, 'out', result.stdout.trim())], { encoding: 'utf8' }).stdout;
      result.list = list;
    }
    return result;
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test('a link inside the uploads is reported, because such an archive cannot be restored', () => {
  const result = run(true);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /link/i);
  assert.match(result.stdout.trim(), /^chapp-backup-.*\.tar\.gz$/);
});

test('without links there is no warning', () => {
  const result = run(false);
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stderr, /link/i);
});

test('staging folders of a restore are not put in a backup', () => {
  const result = run(false, true);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.list, /branding\/a\.png/);
  assert.doesNotMatch(result.list, /restore-(staging|old)/);
});
