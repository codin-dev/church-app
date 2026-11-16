// Run with: node --test src/lib/smsLength.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { smsLength } from './smsLength.ts';

test('counts diacritics as plain letters, since the provider strips them', () => {
  assert.deepEqual(smsLength('ă'.repeat(160)), { characters: 160, segments: 1 });
  assert.deepEqual(smsLength('Pace, ștefan!'), { characters: 13, segments: 1 });
});

test('splits a long text into 153-character parts', () => {
  assert.equal(smsLength('a'.repeat(161)).segments, 2);
  assert.equal(smsLength('a'.repeat(306)).segments, 2);
  assert.equal(smsLength('a'.repeat(307)).segments, 3);
});

test('an empty text is no SMS', () => {
  assert.deepEqual(smsLength(''), { characters: 0, segments: 0 });
});
