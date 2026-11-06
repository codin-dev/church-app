// Run with: node --test src/lib/leaderWords.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { leaderWords, withMain } from './leaderWords.ts';

test('the default title reads as the application always did', () => {
  assert.deepEqual(leaderWords('Pastor', 'Pastori'), {
    title: 'Pastor', lower: 'pastor', plural: 'Pastori', pluralLower: 'pastori',
    the: 'pastorul', thePlural: 'pastorii', ofThe: 'pastorului', ofThePlural: 'pastorilor',
  });
});

test('another title gets its own definite forms', () => {
  const priest = leaderWords('Preot', 'Preoți');
  assert.equal(priest.the, 'preotul');
  assert.equal(priest.thePlural, 'preoții');
  assert.equal(priest.ofThe, 'preotului');
  assert.equal(priest.ofThePlural, 'preoților');
  const parent = leaderWords('Părinte', 'Părinți');
  assert.equal(parent.the, 'părintele');
  assert.equal(parent.ofThe, 'părintelui');
  assert.equal(parent.thePlural, 'părinții');
});

test('only the first word of a longer title is inflected', () => {
  const words = leaderWords('Pastor principal', 'Pastori principali');
  assert.equal(words.the, 'pastorul principal');
  assert.equal(words.ofThe, 'pastorului principal');
  assert.equal(words.thePlural, 'pastorii principali');
  assert.equal(leaderWords('Preot paroh', 'Preoți parohi').the, 'preotul paroh');
  assert.equal(withMain('pastorul principal'), 'pastorul principal');
  assert.equal(withMain('pastorul'), 'pastorul principal');
});

test('a half-set pair reads as the default', () => {
  assert.equal(leaderWords('Preot', '').title, 'Pastor');
  assert.equal(leaderWords('', 'Preoți').plural, 'Pastori');
});

test('blank terms fall back to the defaults', () => {
  assert.equal(leaderWords('', '  ').title, 'Pastor');
  assert.equal(leaderWords('', '  ').plural, 'Pastori');
});
