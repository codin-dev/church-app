// Run with: node --test src/lib/songsHubSettings.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONFIRM_DISCONNECT,
  connectedLabel,
  describeStatus,
  interpretConnectReply,
  interpretStatusReply,
} from './songsHubSettings.ts';

test('shows the code field when not connected', () => {
  const state = interpretStatusReply({ status: 200, body: { success: true, data: { connected: false } } });
  assert.deepEqual(state, { kind: 'ready', status: { connected: false } });
  const view = describeStatus({ connected: false });
  assert.equal(view.showCodeField, true);
  assert.equal(view.showDisconnect, false);
  assert.equal(view.connectedLabel, null);
});

test('shows "Conectat la <hubName>" and the date when connected', () => {
  const status = { connected: true, hubName: 'Cântări Exemplu', hubUrl: 'https://hub.exemplu.ro', connectedAt: '2026-11-17T10:00:00.000Z' };
  const view = describeStatus(status, 'UTC');
  assert.equal(view.showCodeField, false);
  assert.equal(view.showDisconnect, true);
  assert.equal(view.connectedLabel, 'Conectat la Cântări Exemplu');
  assert.equal(view.connectedSince, 'din 17 noiembrie 2026');
  assert.equal(connectedLabel(undefined), 'Conectat la biblioteca de cântări');
});

test('asks for confirmation before disconnecting', () => {
  assert.equal(
    CONFIRM_DISCONNECT,
    'Oamenii bisericii nu vor mai putea intra în biblioteca de cântări cu contul de aici. Continui?',
  );
});

test('shows the server error under the field', () => {
  const failed = interpretConnectReply({ status: 400, body: { success: false, message: 'Codul de conectare nu este valid.' } });
  assert.deepEqual(failed, { ok: false, message: 'Codul de conectare nu este valid.' });
  const noBody = interpretConnectReply({ status: 502, body: {} });
  assert.equal(noBody.ok, false);
  const done = interpretConnectReply({ status: 200, body: { success: true, data: { connected: true, hubName: 'X' } } });
  assert.deepEqual(done, { ok: true, status: { connected: true, hubName: 'X' } });
});

test('hides the feature when the server answers 404', () => {
  assert.deepEqual(interpretStatusReply({ status: 404, body: {} }), { kind: 'unavailable' });
  assert.equal(interpretStatusReply({ status: 500, body: {} }).kind, 'error');
});
