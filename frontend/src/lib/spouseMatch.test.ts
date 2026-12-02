// Run with: node --test src/lib/spouseMatch.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { nameKey, spouseFromRecord } from './spouseMatch.ts';

const women = [
  { id: 7, full_name: 'Maria Exemplu', first_name: 'Maria', last_name: 'Exemplu' },
  { id: 8, full_name: 'Ana-Ioana Ștefănescu', first_name: 'Ana-Ioana', last_name: 'Ștefănescu' },
];

test('compares names without case, diacritics or word order', () => {
  assert.equal(nameKey('  Ștefănescu   Ana-Ioana '), nameKey('ana ioana stefanescu'));
  assert.equal(nameKey(null), '');
});

test('picks the member whose name is written in the head record', () => {
  assert.deepEqual(spouseFromRecord('Exemplu Maria', women), { spouseId: 7, spouseName: '' });
  assert.deepEqual(spouseFromRecord('stefanescu ana ioana', women), { spouseId: 8, spouseName: '' });
});

test('keeps the name as text when no member, or more than one, has it', () => {
  assert.deepEqual(spouseFromRecord(' Elena Exemplu ', women), { spouseId: 0, spouseName: 'Elena Exemplu' });
  const twins = [...women, { id: 9, full_name: 'Maria Exemplu' }];
  assert.deepEqual(spouseFromRecord('Maria Exemplu', twins), { spouseId: 0, spouseName: 'Maria Exemplu' });
});

test('starts empty when the head record has no spouse name', () => {
  assert.deepEqual(spouseFromRecord('', women), { spouseId: 0, spouseName: '' });
  assert.deepEqual(spouseFromRecord(undefined, women), { spouseId: 0, spouseName: '' });
});
