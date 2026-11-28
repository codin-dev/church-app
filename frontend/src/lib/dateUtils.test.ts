// Run with: node --test src/lib/dateUtils.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateAge } from './dateUtils.ts';

const on = (y: number, m: number, d: number) => new Date(y, m - 1, d);

test('is one year less until the birthday comes this year', () => {
  assert.equal(calculateAge('2012-12-15', on(2026, 11, 28)), 13);
  assert.equal(calculateAge('2012-11-29', on(2026, 11, 28)), 13);
});

test('counts the new year from the birthday itself', () => {
  assert.equal(calculateAge('2012-11-28', on(2026, 11, 28)), 14);
  assert.equal(calculateAge('2012-03-01', on(2026, 11, 28)), 14);
});

test('reads a bare date as a calendar day, not UTC midnight', () => {
  assert.equal(calculateAge('2012-11-28', on(2026, 11, 27)), 13);
});

test('accepts the ISO timestamps the API sends and Date objects', () => {
  assert.equal(calculateAge(on(2012, 6, 10), on(2026, 6, 9)), 13);
  assert.equal(calculateAge(new Date(2012, 5, 10).toISOString(), on(2026, 6, 10)), 14);
});

test('has no age without a valid birth date', () => {
  assert.equal(calculateAge(null), null);
  assert.equal(calculateAge(''), null);
  assert.equal(calculateAge('not a date'), null);
});
