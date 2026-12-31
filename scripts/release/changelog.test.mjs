import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preparedVersion, addedEntries, needsEntry, sectionLines, stamp } from './changelog.mjs';

const script = join(dirname(fileURLToPath(import.meta.url)), 'changelog.mjs');
const LOG = '# Changelog\n\nIntro.\n\n## [Unreleased]\n\n- new thing\n\n## [1.2.3] - 2026-11-01\n\n- old thing\n';

test('app paths need an entry, tests and other folders do not', () => {
  for (const p of ['backend/src/index.ts', 'frontend/src/app/page.tsx', 'deploy/update.sh', 'backend/migrations/085_x.sql']) assert.ok(needsEntry(p), p);
  for (const p of ['deploy/tests/x.test.mjs', 'backend/src/a/__tests__/b.ts', 'frontend/src/lib/setup.test.ts', 'scripts/release/release.sh', '.github/workflows/tests.yml', 'docs/RELEASING.md', 'CHANGELOG.md']) assert.ok(!needsEntry(p), p);
});

test('sectionLines stops at the next ## heading', () => {
  assert.deepEqual(sectionLines(LOG, '## [Unreleased]'), ['', '- new thing', '']);
  assert.equal(sectionLines('# C\n', '## [Unreleased]'), null);
});

test('addedEntries counts only new text lines under Unreleased', () => {
  const base = '# C\n\n## [Unreleased]\n\n- a\n\n## [1.0.0] - d\n- x\n';
  assert.deepEqual(addedEntries(base, base), []);
  assert.deepEqual(addedEntries(base, base.replace('- a\n', '- a\n- b\n')), ['- b']);
  // a line added to an old version does not count
  assert.deepEqual(addedEntries(base, base.replace('- x\n', '- x\n- y\n')), []);
  // a base without Unreleased (the first PR after the switch)
  assert.deepEqual(addedEntries('# C\n\n## [1.0.0] - d\n- x\n', base), ['- a']);
});

test('stamp turns Unreleased into the version under a new empty Unreleased', () => {
  const out = stamp(LOG, '1.2.4', '2026-11-12');
  assert.match(out, /## \[Unreleased\]\n\n## \[1\.2\.4\] - 2026-11-12\n\n- new thing\n\n## \[1\.2\.3\]/);
  assert.deepEqual(sectionLines(out, '## [Unreleased]').filter((l) => l.trim()), []);
});

test('stamp refuses an empty Unreleased, a missing one, an existing version and bad input', () => {
  assert.throws(() => stamp(LOG.replace('- new thing\n', ''), '1.2.4', '2026-11-12'), /goală/);
  assert.throws(() => stamp('# C\n\n## [1.2.3] - d\n- x\n', '1.2.4', '2026-11-12'), /Unreleased/);
  assert.throws(() => stamp(LOG, '1.2.3', '2026-11-12'), /deja/);
  assert.throws(() => stamp(LOG, 'v1.2.4', '2026-11-12'), /X\.Y\.Z/);
  assert.throws(() => stamp(LOG, '1.2.4', '12.11.2026'), /AAAA/);
});

/** A scratch repo: base commit on main, then a branch with the given changes */
function repo(changes) {
  const dir = mkdtempSync(join(tmpdir(), 'changelog-'));
  const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  mkdirSync(join(dir, 'backend'));
  writeFileSync(join(dir, 'backend', 'a.ts'), 'a\n');
  writeFileSync(join(dir, 'CHANGELOG.md'), LOG);
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('switch', '-qc', 'pr');
  for (const [path, text] of Object.entries(changes)) writeFileSync(join(dir, path), text);
  git('add', '-A');
  git('commit', '-qm', 'change');
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8' });
  return { dir, run, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test('check fails when the app changed and Unreleased did not', () => {
  const r = repo({ 'backend/a.ts': 'b\n' });
  try {
    const out = r.run('check', 'main');
    assert.equal(out.status, 1);
    assert.match(out.stderr, /no-changelog/);
  } finally { r.done(); }
});

test('check passes with a new line under Unreleased, or with no app change', () => {
  const a = repo({ 'backend/a.ts': 'b\n', 'CHANGELOG.md': LOG.replace('- new thing\n', '- new thing\n- another\n') });
  const b = repo({ 'README.md': 'x\n' });
  try {
    assert.equal(a.run('check', 'main').status, 0);
    assert.equal(b.run('check', 'main').status, 0);
  } finally { a.done(); b.done(); }
});

test('stamp writes the file; a refusal leaves it as it was', () => {
  const r = repo({});
  try {
    assert.equal(r.run('stamp', '1.2.3', '2026-11-12').status, 1);
    assert.equal(readFileSync(join(r.dir, 'CHANGELOG.md'), 'utf8'), LOG);
    assert.equal(r.run('stamp', '1.2.4', '2026-11-12').status, 0);
    assert.match(readFileSync(join(r.dir, 'CHANGELOG.md'), 'utf8'), /## \[1\.2\.4\] - 2026-11-12/);
    assert.equal(r.run('nope').status, 2);
  } finally { r.done(); }
});

test('a feature may prepare a new version while retaining the requirement for a new note', () => {
  const stamped = stamp(LOG, '1.2.4', '2026-11-12');
  assert.equal(preparedVersion(stamped), '1.2.4');
  assert.deepEqual(addedEntries(LOG, stamped), []);
  assert.deepEqual(addedEntries(LOG, stamped.replace('- new thing', '- new thing\n- new feature')), ['- new feature']);
  assert.deepEqual(addedEntries(stamped, stamped.replace('- new thing', '- modified')), []);
  assert.equal(preparedVersion(LOG), null);
  assert.equal(preparedVersion(stamped.replace('- new thing', '')), null);
});
