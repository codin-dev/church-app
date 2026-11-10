import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { mkdtempSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';

const script = join(import.meta.dirname, '..', '..', 'frontend', 'docker-entrypoint.sh');

// Stand-in for dumb-init: reports it ran, drops the `--`, runs the rest.
const dir = mkdtempSync(join(tmpdir(), 'frontend-env-'));
const fakeInit = join(dir, 'dumb-init');
writeFileSync(fakeInit, '#!/bin/sh\necho FAKE_INIT\n[ "$1" = -- ] || exit 9\nshift\nexec "$@"\n');
chmodSync(fakeInit, 0o755);

test('the frontend process keeps only allowlisted variables', () => {
  const env = {
    PATH: process.env.PATH,
    PORT: '3001',
    INTERNAL_API_URL: 'http://backend:3000/api/v1',
    NEXT_PUBLIC_X: '1',
    DB_PASSWORD: 's',
    JWT_SECRET: 's',
    NEXT_SECRET: 's',
    PORTAL_TOKEN: 's',
    HOSTNAME_X: 's',
    SERVICE_URL_FRONTEND: 'https://x',
    DUMB_INIT: fakeInit,
  };
  const res = spawnSync('sh', [script, 'printenv'], { env, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  const lines = res.stdout.split('\n');
  assert.equal(lines[0], 'FAKE_INIT', 'the init process is started by the script');
  assert.ok(!lines.some(l => l.startsWith('DUMB_INIT=')));
  assert.ok(lines.includes('PORT=3001'));
  assert.ok(lines.some(l => l.startsWith('INTERNAL_API_URL=')));
  assert.ok(lines.includes('NEXT_PUBLIC_X=1'));
  for (const name of ['DB_PASSWORD', 'JWT_SECRET', 'NEXT_SECRET', 'PORTAL_TOKEN', 'HOSTNAME_X', 'SERVICE_URL_FRONTEND']) {
    assert.ok(!lines.some(l => l.startsWith(`${name}=`)), `${name} leaked`);
  }
});

test('the command and its arguments are passed through', () => {
  const res = spawnSync('sh', [script, 'sh', '-c', 'echo "$1"', '_', 'a b'], {
    env: { PATH: process.env.PATH, DUMB_INIT: fakeInit }, encoding: 'utf8',
  });
  assert.equal(res.stdout, 'FAKE_INIT\na b\n');
});
