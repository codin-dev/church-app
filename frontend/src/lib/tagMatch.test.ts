// Run with: node --test src/lib/tagMatch.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { foldTagName, matchTags } from './tagMatch.ts';

const tags = [
  { id: 1, name: 'Necesită actualizare', systemKey: 'needs_update', memberCount: 4 },
  { id: 2, name: 'Necesită clarificarea membralității', systemKey: null, memberCount: 1 },
  { id: 3, name: 'Vizită pastorală', systemKey: null, memberCount: 0 },
];

test('folds case, diacritics and spaces the way the server does', () => {
  assert.equal(foldTagName('  Necesită   ACTUALIZARE '), 'necesita actualizare');
  assert.equal(foldTagName('Vizită ş ș'), 'vizita s s');
});

test('shows the tags that contain what was typed, without diacritics', () => {
  const { matches, exact } = matchTags(tags, 'necesita');
  assert.deepEqual(matches.map(t => t.id), [1, 2]);
  assert.equal(exact, null);
});

test('finds the tag with the same name, so no new one is offered', () => {
  assert.equal(matchTags(tags, 'necesită ACTUALIZARE').exact?.id, 1);
});

test('shows every tag when nothing was typed', () => {
  assert.deepEqual(matchTags(tags, '  ').matches.map(t => t.id), [1, 2, 3]);
});
