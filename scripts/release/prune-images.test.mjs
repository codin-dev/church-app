import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), 'prune-images.sh');

// Fake gh: logs every call; `api users/<o>` answers $FAKE_TYPE; listing versions prints $FAKE_VERSIONS (the lines the
// real -q filter would print); DELETE fails for an id listed in $FAKE_DELETE_FAIL.
const FAKE_GH = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_LOG"
args="$*"
case "$args" in
  "api users/"*) echo "\${FAKE_TYPE:-User}" ;;
  "api --paginate "*/versions*) printf '%s' "$FAKE_VERSIONS" ;;
  "api -X DELETE "*) id="\${args##*/}"; [ "$id" = "\${FAKE_DELETE_FAIL:-none}" ] && exit 1; exit 0 ;;
  *) exit 1 ;;
esac
`;

function run(args, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'prune-'));
  writeFileSync(join(dir, 'gh'), FAKE_GH);
  chmodSync(join(dir, 'gh'), 0o755);
  const log = join(dir, 'gh.log');
  writeFileSync(log, '');
  const r = spawnSync('bash', [script, ...args], {
    env: { PATH: `${dir}:${process.env.PATH}`, FAKE_LOG: log, ...env }, encoding: 'utf8',
  });
  const calls = readFileSync(log, 'utf8');
  rmSync(dir, { recursive: true, force: true });
  return { status: r.status, out: r.stdout + r.stderr, calls };
}

// versions 1.0.0 (oldest) to 1.0.<n-1> (newest), ids 100.., listed out of order like the API may return them
const versions = n => Array.from({ length: n }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z ${100 + i} 1.0.${i}\n`)
  .reverse().join('');
const deleted = calls => [...calls.matchAll(/-X DELETE \S+\/versions\/(\d+)/g)].map(m => m[1]);

test('keeps the newest ten and deletes the older ones, in both packages', () => {
  const r = run(['exemplu'], { FAKE_VERSIONS: versions(12) });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(deleted(r.calls), ['101', '100', '101', '100']);
  assert.match(r.calls, /DELETE users\/exemplu\/packages\/container\/church-app-backend\/versions\/100/);
  assert.match(r.calls, /DELETE users\/exemplu\/packages\/container\/church-app-frontend\/versions\/100/);
  assert.match(r.out, /church-app-backend: am șters versiunea 1\.0\.0\./);
});

test('with ten or fewer versions nothing is deleted', () => {
  const r = run(['exemplu'], { FAKE_VERSIONS: versions(10) });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(deleted(r.calls), []);
  assert.match(r.out, /nimic de șters/);
});

test('the number kept can be changed, and an organization uses the orgs endpoint', () => {
  const r = run(['exemplu', '3'], { FAKE_VERSIONS: versions(5), FAKE_TYPE: 'Organization' });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(deleted(r.calls), ['101', '100', '101', '100']);
  assert.match(r.calls, /DELETE orgs\/exemplu\//);
});

test('keeping zero, a bad number or a bad owner is refused before anything is read', () => {
  for (const args of [['exemplu', '0'], ['exemplu', '2.5'], ['ex/../x']]) {
    const r = run(args, { FAKE_VERSIONS: versions(12) });
    assert.notEqual(r.status, 0, args.join(' '));
    assert.equal(r.calls, '', args.join(' '));
  }
});

test('a failed delete is reported and the run fails, but the other versions are still handled', () => {
  const r = run(['exemplu'], { FAKE_VERSIONS: versions(12), FAKE_DELETE_FAIL: '101' });
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /nu am putut șterge church-app-backend 1\.0\.1/);
  assert.deepEqual(deleted(r.calls), ['101', '100', '101', '100']);
});
