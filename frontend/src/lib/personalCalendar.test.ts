import test from 'node:test';
import assert from 'node:assert/strict';
import { duration, groupDates, marker, monthCells, periodLabel, previewPeriod, selectDay, shiftMonth } from './personalCalendar.ts';
import type { MyScheduleEntry } from './mySchedules';

const today = '2027-01-02';
const first = '2027-01-31';
const last = '2027-02-02';
const entry = (date: string, role: string): MyScheduleEntry => ({
  date, kind: 'preaching', role, roleKey: 'rt:1', service: 'Seara',
});

test('month starts on Monday and includes leap days and year boundaries', () => {
  assert.equal(monthCells('2027-02')[0], '2027-02-01');
  assert.equal(monthCells('2027-01')[4], '2027-01-01');
  assert.equal(monthCells('2028-02').at(-1), '2028-02-29');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
  assert.equal(shiftMonth('2027-12', 1), '2028-01');
});

test('one tap selects one day, two taps span months in either direction and a third restarts', () => {
  const start = selectDay(null, first, today);
  assert.equal(duration(start), 1);
  const range = selectDay(start, last, today);
  assert.deepEqual(range, { start: first, end: last, complete: true });
  assert.equal(duration(range), 3);
  assert.deepEqual(selectDay(selectDay(null, last, today), first, today), range);
  assert.deepEqual(selectDay(range, first, today), start);
  assert.equal(periodLabel({start: today, end: first}), '2–31 ianuarie 2027');
});

test('inspecting a past assignment cannot extend a future absence into the past', () => {
  const past = selectDay(selectDay(null, first, today), '2027-01-01', today);
  assert.equal(duration(past), 1);
  assert.equal(selectDay(past, last, today).start, last);
});

test('conflicts include both boundaries, keep multiple roles and distinguish existing absences', () => {
  const entries = [entry(today, 'Predică'), entry(first, 'Îndemn'), entry(first, 'Predică'), entry(last, 'Predică')];
  const period = {start:first, end:last};
  const preview = previewPeriod(period, entries, [{id:1, start:first, end:first}]);
  assert.equal(preview.selected.length, 3);
  assert.equal(groupDates(preview.selected).get(first)?.length, 2);
  assert.equal(preview.newConflict, true);
  assert.equal(preview.covered, undefined);
  const existing = previewPeriod(period, entries, [{id:2, ...period}]);
  assert.equal(existing.covered?.id, 2);
  assert.equal(existing.newConflict, false);
});

test('markers distinguish singing, localized sermons, exhortations and other roles', () => {
  assert.equal(marker({...entry(first, 'Cântări'), kind:'singing'}), 'singing');
  assert.equal(marker(entry(first, 'Predică')), 'sermon');
  assert.equal(marker(entry(first, 'Îndemn')), 'exhortation');
  assert.equal(marker(entry(first, 'Indemn')), 'exhortation');
  assert.equal(marker(entry(first, 'Rugăciune')), 'other');
});
