// Run with: node --test src/lib/accountClaims.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { channelLabel, formatRequestedAt, loginLabel, otherContacts, type PendingClaim } from './accountClaims.ts';

const claim = (over: Partial<PendingClaim> = {}): PendingClaim => ({
  userId: 9, memberId: 42, memberName: 'Florescu Ana', channel: 'phone', contact: '+40722000001',
  login: '40722000001@temp.invalid', memberEmail: 'ana@example.ro', memberPhone: '0722 000 001',
  requestedAt: '2026-11-16T09:05:00.000Z', memberActive: true, ...over,
});

test('channelLabel names the channel in Romanian', () => {
  assert.equal(channelLabel('phone'), 'telefon');
  assert.equal(channelLabel('email'), 'email');
});

test('otherContacts leaves out the phone used, however it is written', () => {
  assert.deepEqual(otherContacts(claim()), ['ana@example.ro']);
});

test('otherContacts leaves out the email used, whatever its case', () => {
  assert.deepEqual(otherContacts(claim({ channel: 'email', contact: 'ana@example.ro', memberEmail: 'Ana@Example.ro' })), ['0722 000 001']);
});

test('otherContacts skips empty fields and placeholder emails', () => {
  assert.deepEqual(otherContacts(claim({ memberEmail: '40722000001@temp.invalid' })), []);
  assert.deepEqual(otherContacts(claim({ memberEmail: null, memberPhone: null })), []);
});

test('formatRequestedAt reads in Romanian, in Romanian time', () => {
  assert.equal(formatRequestedAt('2026-11-16T09:05:00.000Z'), '16 noiembrie 2026, 11:05');
});

test('loginLabel says a placeholder login is the phone number', () => {
  assert.deepEqual(loginLabel(claim()), { text: 'numărul de telefon confirmat', newEmail: false });
});

test('loginLabel flags an email the member file does not have', () => {
  assert.deepEqual(loginLabel(claim({ login: 'altcineva@example.com' })), { text: 'altcineva@example.com', newEmail: true });
});

test('loginLabel does not flag the email already in the file, whatever its case', () => {
  assert.deepEqual(loginLabel(claim({ login: 'ana@example.ro', memberEmail: ' Ana@Example.ro ' })), { text: 'ana@example.ro', newEmail: false });
});
