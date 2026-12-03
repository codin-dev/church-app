// Run with: node --test src/lib/releaseNotice.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatReleaseDate, noteBlocks, releaseHeading, noticeToShow, updateCheckMessage, versionsBehind, type ReleaseNotice } from './releaseNotice.ts';

test('noteBlocks groups consecutive dash lines into one list', () => {
  assert.deepEqual(noteBlocks('a\n- b\n- c\nd'), [
    { kind: 'paragraph', text: 'a' },
    { kind: 'list', items: ['b', 'c'] },
    { kind: 'paragraph', text: 'd' },
  ]);
});

test('noteBlocks ignores blank lines and keeps markup as plain text', () => {
  assert.deepEqual(noteBlocks('\n<b>x</b>\n\n'), [{ kind: 'paragraph', text: '<b>x</b>' }]);
});

test('versionsBehind follows the Romanian "de" rule', () => {
  assert.equal(versionsBehind(1), '1 versiune');
  assert.equal(versionsBehind(2), '2 versiuni');
  assert.equal(versionsBehind(19), '19 versiuni');
  assert.equal(versionsBehind(20), '20 de versiuni');
  assert.equal(versionsBehind(101), '101 versiuni');
});

test('formatReleaseDate formats in Romanian, Bucharest time', () => {
  assert.equal(formatReleaseDate('2026-12-02T10:00:00Z'), '2 decembrie 2026');
});

test('formatReleaseDate returns an empty string for an invalid date', () => {
  assert.equal(formatReleaseDate('not a date'), '');
});

test('releaseHeading shows the date only when there is one', () => {
  assert.equal(releaseHeading('1.5.0', '2 decembrie 2026'), '1.5.0 · 2 decembrie 2026');
  assert.equal(releaseHeading('1.5.0', ''), '1.5.0');
  assert.equal(releaseHeading('1.5.0'), '1.5.0');
});

const base: ReleaseNotice = { current: '1.5.0', updateAvailable: null, whatsNew: null };
const update = { latest: '1.6.0', missing: [], olderVersionsOmitted: false };
const whatsNew = { from: null, versions: [{ version: '1.5.0', notes: '' }] };

test('noticeToShow prefers whats_new, then update_available, else null', () => {
  assert.deepEqual(noticeToShow({ ...base, updateAvailable: update, whatsNew }), { kind: 'whats_new', version: '1.5.0' });
  assert.deepEqual(noticeToShow({ ...base, updateAvailable: update }), { kind: 'update_available', version: '1.6.0' });
  assert.equal(noticeToShow(base), null);
});

const checkNotice = (latest: string | null): ReleaseNotice => ({
  current: '1.5.1',
  updateAvailable: latest ? { latest, missing: [{ version: latest, publishedAt: '2026-12-04T10:00:00Z', notes: '- a' }], olderVersionsOmitted: false } : null,
  whatsNew: null,
});

test('updateCheckMessage names the new version', () => {
  assert.deepEqual(updateCheckMessage({ configured: true, checked: true, notice: checkNotice('1.6.0') }),
    { text: 'Versiune nouă disponibilă: 1.6.0', tone: 'new' });
});

test('updateCheckMessage says the install is the newest', () => {
  assert.deepEqual(updateCheckMessage({ configured: true, checked: true, notice: checkNotice(null) }),
    { text: 'Aveți cea mai nouă versiune.', tone: 'ok' });
});

test('updateCheckMessage says the check failed, never that the install is the newest', () => {
  assert.deepEqual(updateCheckMessage({ configured: true, checked: false, notice: checkNotice(null) }),
    { text: 'Nu am putut verifica acum. Încercați mai târziu.', tone: 'error' });
});

test('updateCheckMessage says the check is turned off on this server', () => {
  assert.equal(updateCheckMessage({ configured: false, checked: false, notice: checkNotice(null) }).text,
    'Verificarea versiunilor noi este oprită pe acest server.');
});
