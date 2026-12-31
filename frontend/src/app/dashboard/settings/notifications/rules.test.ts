import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstInvalid, type AlertData } from './rules.ts';

const data: AlertData = {
  defaults: [], events: [], footer: '', group: false,
  limits: { title: 100, body: 300, subject: 150, message: 2000, text: 320 },
  rules: [
    { id: 'registration', email: true, push: true, sms: false, title: 'Title', body: 'Body', subject: 'Subject', message: 'Message', text: 'SMS' },
    { id: 'account.received', email: true, push: false, sms: false, title: 'Title', body: 'Body', subject: 'Subject', message: 'Message', text: 'SMS' },
  ],
};

test('accepts complete templates even with some channels disabled', () => {
  assert.equal(firstInvalid(data), undefined);
});

test('locates invalid templates on another tab or channel before saving', () => {
  const draft = structuredClone(data);
  draft.rules[1].message = '   ';
  assert.deepEqual(firstInvalid(draft), { id: 'account.received', channel: 'email', field: 'message' });
  draft.rules[0].text = 'x'.repeat(321);
  assert.deepEqual(firstInvalid(draft), { id: 'registration', channel: 'sms', field: 'text' });
});

test('validates required variables only in fields supported by this channel', () => {
  const draft = structuredClone(data);
  draft.rules[0].title = '';
  draft.rules[0].body = '';
  draft.rules[0].text = '';
  draft.templates = [{ id: 'registration', label: 'Test', section: 'auth', channels: ['email'], locked: true,
    tokens: { subject: [], message: ['link'] }, required: { message: ['link'] } }];
  assert.equal(firstInvalid(draft)?.field, 'message');
  draft.rules[0].message = 'Test\n{link}';
  assert.equal(firstInvalid(draft), undefined);
  draft.rules[0].message += '\n{unknown}';
  assert.equal(firstInvalid(draft)?.field, 'message');
});
