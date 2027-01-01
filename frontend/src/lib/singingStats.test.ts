import test from 'node:test';
import assert from 'node:assert/strict';
import { singingStats } from './singingStats.ts';

test('a singing organist has two roles but one appearance and absent singers stay visible', () => {
  const people = [1, 2].map(id => ({ id, name: 'Singer ' + id, lead: true, backup: false, organ: true }));
  const [first, second] = singingStats({ people, teams: [
    { date: '2027-01-03', service: 'Dimineata', seats: [{ role: 'organLead', member: 1, candidates: [1] }] },
    { date: '2027-01-03', service: 'Seara', seats: [{ role: 'lead', member: 1, candidates: [1, 2] }] },
  ] });
  assert.deepEqual([first.total, first.organ, first.lead, first.morning, first.evening], [2, 1, 2, 1, 1]);
  assert.equal(first.appearances.length, 2);
  assert.equal(second.total, 0);
});

test('instrument-only and backing vocal substitutes have separate counts', () => {
  const people = [1, 2].map(id => ({ id, name: 'Singer ' + id, lead: false, backup: id === 2, organ: true }));
  const [first, second] = singingStats({ people, teams: [
    { date: '2027-01-03', service: 'Dimineata', seats: [{ role: 'organ', member: 1, candidates: [1] }] },
    { date: '2027-01-03', service: 'Seara', seats: [{ role: 'organBackup', member: 2, candidates: [2] }] },
  ] });
  assert.deepEqual([first.total, first.organ, first.lead, first.backup], [1, 1, 0, 0]);
  assert.deepEqual([second.total, second.organ, second.lead, second.backup], [1, 1, 0, 1]);
});
