import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const script = join(import.meta.dirname, '..', '..', 'frontend', 'docker-entrypoint.sh');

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
  };
  const res = spawnSync('sh', [script, 'printenv'], { env, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  const lines = res.stdout.split('\n');
  assert.ok(lines.includes('PORT=3001'));
  assert.ok(lines.some(l => l.startsWith('INTERNAL_API_URL=')));
  assert.ok(lines.includes('NEXT_PUBLIC_X=1'));
  for (const name of ['DB_PASSWORD', 'JWT_SECRET', 'NEXT_SECRET', 'PORTAL_TOKEN', 'HOSTNAME_X', 'SERVICE_URL_FRONTEND']) {
    assert.ok(!lines.some(l => l.startsWith(`${name}=`)), `${name} leaked`);
  }
});

test('the command and its arguments are passed through', () => {
  const res = spawnSync('sh', [script, 'sh', '-c', 'echo "$1"', '_', 'a b'], {
    env: { PATH: process.env.PATH }, encoding: 'utf8',
  });
  assert.equal(res.stdout, 'a b\n');
});
