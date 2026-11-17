// Run with: node --test src/lib/oidcContinue.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONNECT_FAILED, abortOidc, apiOriginFor, continueOidc, isProviderUrl } from './oidcContinue.ts';

type Reply = { status: number; body: { redirectTo?: string; error?: string } };

function deps(hasToken: boolean, reply: Reply | Error) {
  const calls: string[] = [];
  return {
    calls,
    deps: {
      hasToken: () => hasToken,
      apiOrigin: 'https://api.example.com',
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

test('shows the server message on 410, with nothing left to cancel', async () => {
  const d = deps(true, { status: 410, body: { error: 'Cererea de conectare a expirat.' } });
  assert.deepEqual(await continueOidc('abc', d.deps),
    { kind: 'error', message: 'Cererea de conectare a expirat.', cancellable: false });
  assert.deepEqual(await continueOidc('abc', deps(true, { status: 410, body: {} }).deps),
    { kind: 'error', message: CONNECT_FAILED, cancellable: false });
});

test('shows the connection message on any other failure', async () => {
  const expected = { kind: 'error', message: 'Conectarea la biblioteca de cântări nu a reușit. Încearcă din nou.', cancellable: true };
  assert.equal(CONNECT_FAILED, expected.message);
  assert.deepEqual(await continueOidc('abc', deps(true, { status: 500, body: {} }).deps), expected);
  assert.deepEqual(await continueOidc('abc', deps(true, { status: 200, body: {} }).deps), expected);
  assert.deepEqual(await continueOidc('abc', deps(true, new Error('network')).deps), expected);
});

test('encodes the uid in the path and in the login return address', async () => {
  const d = deps(false, { status: 200, body: {} });
  assert.deepEqual(await continueOidc('a/b', d.deps), { kind: 'login', url: '/login?redirectUrl=%2Foidc%2Fcontinue%2Fa%252Fb' });
});

test('follows only an http(s) redirect on the API origin', async () => {
  const failed = { kind: 'error', message: CONNECT_FAILED, cancellable: true };
  for (const redirectTo of ['https://evil.example.com/resume', 'javascript:alert(1)', 'http://api.example.com/resume',
    'https://api.example.com.evil.example.com/x', '/relative', 'not a url']) {
    assert.deepEqual(await continueOidc('abc', deps(true, { status: 200, body: { redirectTo } }).deps), failed, redirectTo);
  }
});

test('abort follows the same rule', async () => {
  const origin = 'https://api.example.com';
  const reply = (redirectTo: string) => async () => ({ status: 200, body: { redirectTo } });
  assert.equal(await abortOidc('abc', reply('https://api.example.com/resume'), origin), 'https://api.example.com/resume');
  assert.equal(await abortOidc('abc', reply('https://evil.example.com/cb'), origin), null);
  assert.equal(await abortOidc('abc', reply('javascript:alert(1)'), origin), null);
  assert.equal(await abortOidc('abc', async () => ({ status: 410, body: {} }), origin), null);
});

test('finds the API origin from an absolute or relative API base', () => {
  assert.equal(apiOriginFor('/api/v1', 'https://biserica.exemplu.ro'), 'https://biserica.exemplu.ro');
  assert.equal(apiOriginFor('http://localhost:3010/api/v1', 'http://localhost:3001'), 'http://localhost:3010');
  assert.equal(isProviderUrl('https://biserica.exemplu.ro/api/v1/oidc/auth/x', 'https://biserica.exemplu.ro'), true);
  assert.equal(isProviderUrl('data:text/html,hi', 'null'), false);
});
