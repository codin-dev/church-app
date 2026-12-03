import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addRelease } from './update-feed.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const FILE = 'church-app-latest.json';

const entry = (version, notes = `Notes ${version}`) => ({ version, publishedAt: '2026-12-01T10:00:00Z', notes });

test('addRelease on a missing feed makes a feed with one entry', () => {
  const feed = addRelease(null, entry('1.5.0'));
  assert.deepEqual(feed, { schemaVersion: 1, releases: [entry('1.5.0')] });
});

test('addRelease keeps the newest 30, the new version first', () => {
  const releases = Array.from({ length: 30 }, (_, i) => entry(`1.${29 - i}.0`)); // 1.29.0 ... 1.0.0
  const feed = addRelease({ schemaVersion: 1, releases }, entry('1.30.0'));
  assert.equal(feed.releases.length, 30);
  assert.equal(feed.releases[0].version, '1.30.0');
  assert.equal(feed.releases[29].version, '1.1.0');
});

test('addRelease replaces an entry with the same version in place', () => {
  const feed = addRelease(
    { schemaVersion: 1, releases: [entry('1.5.0', 'old'), entry('1.4.0')] },
    entry('1.5.0', 'new'),
  );
  assert.deepEqual(feed.releases.map((r) => [r.version, r.notes]), [['1.5.0', 'new'], ['1.4.0', 'Notes 1.4.0']]);
});

test('addRelease refuses a version lower than the newest', () => {
  assert.throws(() => addRelease({ schemaVersion: 1, releases: [entry('1.5.0')] }, entry('1.4.0')), /1\.4\.0/);
});

test('addRelease compares versions as numbers', () => {
  const feed = addRelease({ schemaVersion: 1, releases: [entry('1.9.0')] }, entry('1.10.0'));
  assert.equal(feed.releases[0].version, '1.10.0');
});

// Fake gh: records calls; `api gists/<id>` prints $FAKE_GIST, PATCH copies stdin to $FAKE_OUT,
// `release view` prints the publish date.
const FAKE_GH = `#!/usr/bin/env bash
printf '%s|GH_TOKEN=%s\\n' "$*" "$GH_TOKEN" >> "$FAKE_LOG"
case "$1 $2" in
  "release view") echo "2026-12-01T10:00:00Z" ;;
  "api --method") cat > "$FAKE_OUT" ;;
  "api gists/"*) cat "$FAKE_GIST" ;;
  *) exit 1 ;;
esac
`;

const git = (cwd, ...args) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
};

function fixture({ gist, changelog = '# Changelog\n\n## [Unreleased]\n\n## [1.5.0] - 2026-12-01\n\n- Added a thing.\n\n- Fixed a bug.\n', terms = 'forbiddenword\n' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'updfeed-'));
  const repo = join(dir, 'repo');
  mkdirSync(join(repo, 'scripts', 'release'), { recursive: true });
  for (const f of ['update-feed.mjs', 'changelog.mjs', 'scan-terms.mjs', 'scan-content.mjs']) {
    cpSync(join(here, f), join(repo, 'scripts', 'release', f));
  }
  writeFileSync(join(repo, 'CHANGELOG.md'), changelog);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.email', 't@example.com');
  git(repo, 'config', 'user.name', 't');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'base');
  git(repo, 'tag', 'v1.5.0');
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'gh'), FAKE_GH);
  chmodSync(join(bin, 'gh'), 0o755);
  writeFileSync(join(dir, 'terms.txt'), terms);
  writeFileSync(join(dir, 'gist.json'), JSON.stringify(gist ?? { files: {} }));
  return { dir, repo, bin };
}

const gistWith = (content) => ({ files: { [FILE]: { content } } });

function run(fx, { version = '1.5.0', env = {} } = {}) {
  const r = spawnSync('node', ['scripts/release/update-feed.mjs', version], {
    cwd: fx.repo,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${fx.bin}:${process.env.PATH}`,
      GH_TOKEN: 'test-token',
      UPDATE_FEED_GIST_ID: 'abc123',
      FORBIDDEN_TERMS_FILE: join(fx.dir, 'terms.txt'),
      FAKE_LOG: join(fx.dir, 'gh.log'),
      FAKE_OUT: join(fx.dir, 'patch.json'),
      FAKE_GIST: join(fx.dir, 'gist.json'),
      ...env,
    },
  });
  const patchPath = join(fx.dir, 'patch.json');
  return { ...r, patch: existsSync(patchPath) ? JSON.parse(readFileSync(patchPath, 'utf8')) : null };
}

test('CLI patches the gist with the new release first', () => {
  const old = { schemaVersion: 1, releases: [entry('1.4.0')] };
  const fx = fixture({ gist: gistWith(JSON.stringify(old)) });
  const r = run(fx);
  assert.equal(r.status, 0, r.stderr);
  const content = r.patch.files[FILE].content;
  assert.ok(content.endsWith('\n'));
  const feed = JSON.parse(content);
  assert.equal(feed.schemaVersion, 1);
  assert.deepEqual(feed.releases.map((x) => x.version), ['1.5.0', '1.4.0']);
  assert.equal(feed.releases[0].notes, '- Added a thing.\n- Fixed a bug.');
  assert.equal(feed.releases[0].publishedAt, '2026-12-01T10:00:00Z');
  const log = readFileSync(join(fx.dir, 'gh.log'), 'utf8');
  assert.match(log, /api --method PATCH gists\/abc123 --input -/);
});

test('CLI creates the feed when the gist has no such file yet', () => {
  const fx = fixture();
  const r = run(fx);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.patch.files[FILE].content).releases.length, 1);
});

test('CLI changes nothing when the version is already in the feed (the other release workflow added it)', () => {
  const feed = { schemaVersion: 1, releases: [entry('1.6.0'), entry('1.5.0')] };
  const fx = fixture({ gist: gistWith(JSON.stringify(feed)) });
  const r = run(fx);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /conține deja versiunea 1\.5\.0/);
  assert.equal(r.patch, null);
  const log = readFileSync(join(fx.dir, 'gh.log'), 'utf8');
  assert.doesNotMatch(log, /release view|--method PATCH/);
});

test('CLI refuses without UPDATE_FEED_GIST_ID and names it', () => {
  const fx = fixture();
  const r = run(fx, { env: { UPDATE_FEED_GIST_ID: '' } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /UPDATE_FEED_GIST_ID/);
  assert.equal(r.patch, null);
});

test('CLI in GitHub Actions refuses without GH_TOKEN and names the secret', () => {
  const fx = fixture();
  const r = run(fx, { env: { GH_TOKEN: '', GITHUB_ACTIONS: 'true' } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /UPDATE_FEED_TOKEN/);
  assert.equal(r.patch, null);
});

test('CLI run locally without GH_TOKEN uses the gh login', () => {
  const fx = fixture();
  const r = run(fx, { env: { GH_TOKEN: '', GITHUB_ACTIONS: '', GITHUB_TOKEN: '' } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.patch.files[FILE].content).releases[0].version, '1.5.0');
});

test('CLI refuses a version that is not X.Y.Z', () => {
  const fx = fixture();
  const r = run(fx, { version: '1.5' });
  assert.equal(r.status, 1);
  assert.equal(r.patch, null);
});

test('CLI does not overwrite a gist file that is not valid JSON', () => {
  const fx = fixture({ gist: gistWith('not json') });
  const r = run(fx);
  assert.equal(r.status, 1);
  assert.equal(r.patch, null);
});

test('CLI refuses when the CHANGELOG section is empty', () => {
  const fx = fixture({ changelog: '# Changelog\n\n## [1.5.0] - 2026-12-01\n\n\n## [1.4.0] - 2026-11-01\n\n- x\n' });
  const r = run(fx);
  assert.equal(r.status, 1);
  assert.equal(r.patch, null);
});

test('CLI refuses notes of 20000 characters or more', () => {
  const fx = fixture({ changelog: `# Changelog\n\n## [1.5.0] - 2026-12-01\n\n- ${'a'.repeat(20000)}\n` });
  const r = run(fx);
  assert.equal(r.status, 1);
  assert.equal(r.patch, null);
});

test('CLI refuses a feed of 100 KB or more', () => {
  const big = Array.from({ length: 30 }, (_, i) => ({ ...entry(`0.${i}.0`), notes: 'a'.repeat(19000) }))
    .reverse();
  const fx = fixture({ gist: gistWith(JSON.stringify({ schemaVersion: 1, releases: big })) });
  const r = run(fx, { version: '1.5.0' });
  assert.equal(r.status, 1);
  assert.equal(r.patch, null);
});

test('CLI stops when the scan finds a forbidden term', () => {
  const fx = fixture({ changelog: '# Changelog\n\n## [1.5.0] - 2026-12-01\n\n- Mentions forbiddenword here.\n' });
  const r = run(fx);
  assert.equal(r.status, 1);
  assert.equal(r.patch, null);
  assert.match(r.stderr, /node scripts\/release\/scan-terms\.mjs \./);
  assert.doesNotMatch(r.stderr + r.stdout, /forbiddenword/);
});

test('CLI reads the release with GITHUB_TOKEN and the gist with GH_TOKEN', () => {
  const fx = fixture();
  const r = run(fx, { env: { GH_TOKEN: 'gist-token', GITHUB_TOKEN: 'workflow-token' } });
  assert.equal(r.status, 0, r.stderr);
  const lines = readFileSync(join(fx.dir, 'gh.log'), 'utf8').trim().split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines.find((l) => l.startsWith('release view')), /GH_TOKEN=workflow-token$/);
  for (const l of lines.filter((l) => l.startsWith('api'))) assert.match(l, /GH_TOKEN=gist-token$/);
});

test('CLI refuses a gist entry whose version is not X.Y.Z', () => {
  const bad = { schemaVersion: 1, releases: [{ version: 5, publishedAt: 'x', notes: 'y' }] };
  const fx = fixture({ gist: gistWith(JSON.stringify(bad)) });
  const r = run(fx);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Eroare/);
  assert.equal(r.patch, null);
});
