// Run with: node --test src/lib/notificationChoices.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { choicesAfterToggle, isNothing } from './notificationChoices.ts';

const all = { email: true, push: true, sms: true };

test('"nimic" turns every channel off', () => {
  assert.deepEqual(choicesAfterToggle(all, 'none', true), { email: false, push: false, sms: false });
});

test('turning "nimic" off brings back email and push', () => {
  assert.deepEqual(choicesAfterToggle({ email: false, push: false, sms: false }, 'none', false), { email: true, push: true, sms: false });
});

test('a channel changes on its own', () => {
  assert.deepEqual(choicesAfterToggle({ email: false, push: false, sms: false }, 'sms', true), { email: false, push: false, sms: true });
  assert.deepEqual(choicesAfterToggle(all, 'email', false), { email: false, push: true, sms: true });
});

test('"nimic" is shown exactly when every channel is off', () => {
  assert.equal(isNothing({ email: false, push: false, sms: false }), true);
  assert.equal(isNothing({ email: false, push: false, sms: true }), false);
});
