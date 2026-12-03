// Run with: node --test src/lib/memberStatusChange.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarDay, choicesFor, detailsError, emptyForm, formatDay, statusPayload } from './memberStatusChange.ts';

const today = '2026-12-03';

test('an active member is offered only the ways of leaving', () => {
  assert.deepEqual(choicesFor('active').map(c => c.value), ['transfer', 'deceased', 'excluded', 'manual']);
});

test('a former member is offered reactivation first', () => {
  assert.equal(choicesFor('transfer')[0].value, 'active');
});

test('a death needs only the date', () => {
  assert.equal(detailsError({ ...emptyForm(today), status: 'deceased' }, today), null);
});

test('a transfer needs the church, an inactive status a reason', () => {
  assert.equal(detailsError({ ...emptyForm(today), status: 'transfer' }, today), 'Scrieți biserica la care merge.');
  assert.equal(detailsError({ ...emptyForm(today), status: 'manual' }, today), 'Alegeți sau scrieți un motiv.');
});

test('refuses a date in the future', () => {
  assert.equal(detailsError({ ...emptyForm(today), status: 'deceased', effectiveDate: '2026-12-04' }, today), 'Data nu poate fi în viitor.');
});

test('sends the family choice only with a transfer', () => {
  const transfer = statusPayload({ ...emptyForm(today), status: 'transfer', transferToChurch: ' Biserica Speranța ', familyMemberIds: [4] });
  assert.deepEqual(transfer, {
    status: 'transfer', effectiveDate: today, reason: null, transferToChurch: 'Biserica Speranța', notes: null, familyMemberIds: [4],
  });
  const death = statusPayload({ ...emptyForm(today), status: 'deceased', transferToChurch: 'leftover', familyMemberIds: [4] });
  assert.equal('familyMemberIds' in death, false);
  assert.equal(death.transferToChurch, null);
});

test('formats a day and a timestamp the Romanian way', () => {
  assert.equal(formatDay('2026-12-03'), '03.12.2026');
  assert.equal(formatDay(null), '');
});

test('reads the calendar day of a timestamp in the local zone, not by cutting the UTC text', () => {
  assert.equal(calendarDay('2026-11-20'), '2026-11-20');
  const localMidnight = new Date(2026, 10, 20).toISOString();
  assert.equal(calendarDay(localMidnight), '2026-11-20');
  assert.equal(calendarDay(null), '');
});
