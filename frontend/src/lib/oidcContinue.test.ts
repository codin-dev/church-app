// Run with: node --test src/lib/oidcContinue.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONNECT_FAILED, continueOidc } from './oidcContinue.ts';

type Reply = { status: number; body: { redirectTo?: string; error?: string } };

function deps(hasToken: boolean, reply: Reply | Error) {
  const calls: string[] = [];
  return {
    calls,
    deps: {
      hasToken: () => hasToken,
      post: async (path: string) => {
        calls.push(path);
        if (reply instanceof Error) throw reply;
        return reply;
      },
    },
  };
}

const LOGIN = { kind: 'login', url: '/login?redirectUrl=%2Foidc%2Fcontinue%2Fabc' };

test('sends a visitor without a token to login and back', async () => {
  const d = deps(false, { status: 200, body: {} });
  assert.deepEqual(await continueOidc('abc', d.deps), LOGIN);
  assert.deepEqual(d.calls, []);
});

test('sends a 401 to login the same way', async () => {
  const d = deps(true, { status: 401, body: {} });
  assert.deepEqual(await continueOidc('abc', d.deps), LOGIN);
  assert.deepEqual(d.calls, ['/oidc/interaction/abc/confirm']);
});

test('redirects to redirectTo on 200', async () => {
  const d = deps(true, { status: 200, body: { redirectTo: 'https://api.example.com/resume' } });
  assert.deepEqual(await continueOidc('abc', d.deps), { kind: 'redirect', url: 'https://api.example.com/resume' });
});

test('shows the server message on 410', async () => {
  const d = deps(true, { status: 410, body: { error: 'Cererea de conectare a expirat.' } });
  assert.deepEqual(await continueOidc('abc', d.deps), { kind: 'error', message: 'Cererea de conectare a expirat.' });
});

test('shows the connection message on any other failure', async () => {
  const expected = { kind: 'error', message: 'Conectarea la biblioteca de cântări nu a reușit. Încearcă din nou.' };
  assert.equal(CONNECT_FAILED, expected.message);
  assert.deepEqual(await continueOidc('abc', deps(true, { status: 500, body: {} }).deps), expected);
  assert.deepEqual(await continueOidc('abc', deps(true, { status: 200, body: {} }).deps), expected);
  assert.deepEqual(await continueOidc('abc', deps(true, new Error('network')).deps), expected);
  assert.deepEqual(await continueOidc('abc', deps(true, { status: 410, body: {} }).deps), expected);
});

test('encodes the uid in the path and in the login return address', async () => {
  const d = deps(false, { status: 200, body: {} });
  assert.deepEqual(await continueOidc('a/b', d.deps), { kind: 'login', url: '/login?redirectUrl=%2Foidc%2Fcontinue%2Fa%252Fb' });
});
