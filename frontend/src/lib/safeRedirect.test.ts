// Run with: node --test src/lib/safeRedirect.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { safeRedirectPath } from './safeRedirect.ts';

test('keeps a path inside the app, with its query and hash', () => {
  assert.equal(safeRedirectPath('/setup'), '/setup');
  assert.equal(safeRedirectPath('/proiecte/acoperis/prezentare?x=1#top'), '/proiecte/acoperis/prezentare?x=1#top');
  assert.equal(safeRedirectPath(encodeURI('/dashboard/members')), '/dashboard/members');
});

test('falls back to the dashboard for anything that could leave the app or run code', () => {
  const hostile = [
    null, '', 'dashboard', 'javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)',
    'data:text/html,x', 'https://example.com', '//example.com', '/\\example.com', '\\\\example.com',
    '/\texample.com', '/%0d%0aSet-Cookie:x', 'http:example.com',
  ];
  for (const value of hostile) {
    assert.equal(safeRedirectPath(value), '/dashboard', String(value));
  }
});

test('uses the given fallback', () => {
  assert.equal(safeRedirectPath('https://example.com', '/'), '/');
});
