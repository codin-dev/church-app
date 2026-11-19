// Run with: node --test src/lib/songsHubMenu.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { songsHubMenuTarget, SONGS_HUB_SETTINGS_PATH } from './songsHubMenu.ts';

test('connected: opens the hub url as an external link', () => {
  const target = songsHubMenuTarget({ status: 200, body: { success: true, data: { connected: true, url: 'https://hub.example.com/c/1' } } });
  assert.deepEqual(target, { href: 'https://hub.example.com/c/1', external: true });
});

test('not connected, can connect: links to the settings page inside the app', () => {
  const target = songsHubMenuTarget({ status: 200, body: { success: true, data: { connected: false, canConnect: true } } });
  assert.deepEqual(target, { href: SONGS_HUB_SETTINGS_PATH, external: false });
});

test('not connected, cannot connect: hidden', () => {
  assert.equal(songsHubMenuTarget({ status: 200, body: { success: true, data: { connected: false, canConnect: false } } }), null);
});

test('connected without a url: hidden', () => {
  assert.equal(songsHubMenuTarget({ status: 200, body: { success: true, data: { connected: true } } }), null);
});

test('failed request or error status: hidden', () => {
  assert.equal(songsHubMenuTarget(null), null);
  assert.equal(songsHubMenuTarget({ status: 404, body: {} }), null);
  assert.equal(songsHubMenuTarget({ status: 403, body: { success: false } }), null);
  assert.equal(songsHubMenuTarget({ status: 200, body: {} }), null);
});
