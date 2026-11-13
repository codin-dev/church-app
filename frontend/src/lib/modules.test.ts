// Run with: node --test src/lib/modules.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { moduleForPath, parseDisabledModules } from './modules.ts';

test('moduleForPath maps pages to their module', () => {
  assert.equal(moduleForPath('/dashboard/songs'), 'songs');
  assert.equal(moduleForPath('/dashboard/songs/12/edit'), 'songs');
  assert.equal(moduleForPath('/dashboard/cantari/trupe'), 'songs');
  assert.equal(moduleForPath('/dashboard/projects/3'), 'projects');
  assert.equal(moduleForPath('/proiecte/biserica-noua'), 'projects');
  assert.equal(moduleForPath('/baptism-request'), 'baptism_requests');
  assert.equal(moduleForPath('/dashboard/schedules/new'), 'schedules');
  assert.equal(moduleForPath('/dashboard/inventory'), 'inventory');
  assert.equal(moduleForPath('/dashboard/committees/4'), 'committees');
  assert.equal(moduleForPath('/dashboard/agenda'), 'agenda');
});

test('moduleForPath leaves shared pages and look-alike paths alone', () => {
  for (const path of ['/dashboard', '/dashboard/settings', '/dashboard/settings/ai', '/dashboard/members', '/login', '/dashboard/songsters', '/dashboard/projectsX', '/dashboard/agendas']) {
    assert.equal(moduleForPath(path), null);
  }
});

test('parseDisabledModules ignores anything malformed or unknown', () => {
  assert.deepEqual(parseDisabledModules(['songs', 'nope', 5, null]), ['songs']);
  assert.deepEqual(parseDisabledModules('songs'), []);
  assert.deepEqual(parseDisabledModules(undefined), []);
  assert.deepEqual(parseDisabledModules({ songs: true }), []);
});
