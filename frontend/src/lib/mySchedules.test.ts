// Run with: node --test src/lib/mySchedules.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatEntryDay, groupByMonth, type MyScheduleEntry } from './mySchedules.ts';

const entry = (date: string): MyScheduleEntry => ({ date, service: 'Dimineata', kind: 'preaching', role: 'Predică', roleKey: 'rt:1' });

test('groupByMonth keeps order and groups by month', () => {
  const out = groupByMonth([entry('2026-12-06'), entry('2026-12-20'), entry('2027-01-03')]);
  assert.deepEqual(out.map(g => [g.month, g.entries.length]), [['decembrie 2026', 2], ['ianuarie 2027', 1]]);
});

test('formatEntryDay reads in Romanian without shifting the day', () => {
  assert.equal(formatEntryDay('2026-12-06'), 'duminică, 6 decembrie');
});

test('groupByMonth also keeps a most-recent-first order', () => {
  const out = groupByMonth([entry('2026-11-08'), entry('2026-10-25'), entry('2026-10-04')]);
  assert.deepEqual(out.map(g => [g.month, g.entries.length]), [['noiembrie 2026', 1], ['octombrie 2026', 2]]);
});
