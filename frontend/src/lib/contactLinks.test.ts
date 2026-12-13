import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dialable, emailBreakParts, mailtoHref, smsHref, telHref } from './contactLinks.ts';

test('dialable keeps digits and a leading plus only', () => {
  assert.equal(dialable(' 0722 123 456 '), '0722123456');
  assert.equal(dialable('+40 (722) 123-456'), '+40722123456');
});

test('tel, sms and mailto links', () => {
  assert.equal(telHref('0722 123 456'), 'tel:0722123456');
  assert.equal(smsHref('+40 722 123 456'), 'sms:+40722123456');
  assert.equal(mailtoHref(' ion.popescu@exemplu.ro '), 'mailto:ion.popescu@exemplu.ro');
});

test('emailBreakParts splits after @ and before dots, and joins back unchanged', () => {
  const email = 'ion.popescu89@exemplu.ro';
  const parts = emailBreakParts(email);
  assert.deepEqual(parts, ['ion', '.popescu89@', 'exemplu', '.ro']);
  assert.equal(parts.join(''), email);
});
