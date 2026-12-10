import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const REG = 'localhost:5000/org';

// Fake docker: logs every call. FAKE_NO_IMAGE=<text> makes `manifest inspect` fail for images containing it.
// FAKE_ARM_ON=<text> makes `buildx imagetools inspect` report arm64 for images containing it.
const FAKE_DOCKER = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_LOG"
case "$1" in
  manifest) case "$3" in *"\${FAKE_NO_IMAGE:-@@}"*) echo "manifest unknown" >&2; exit 1 ;; esac; echo '{}'; exit 0 ;;
  buildx)
    if [ "$3" = inspect ]; then
      case "$4" in *"\${FAKE_ARM_ON:-@@}"*) echo "Platform: linux/amd64"; echo "Platform: linux/arm64" ;; *) echo "Platform: linux/amd64" ;; esac
    fi
    exit 0 ;;
  build) ctx="\${@: -1}"; echo "context $ctx" >> "$FAKE_LOG"; ls -A "$ctx" > "$FAKE_LOG.ctx.$(basename "$ctx")"; exit 0 ;;
  image) echo "\${FAKE_ARCH:-arm64}"; exit 0 ;;
  push) case "$2" in *"\${FAKE_PUSH_FAIL:-@@}"*) echo "push failed" >&2; exit 1 ;; esac; exit 0 ;;
  *) exit 0 ;;
esac
`;

function sandbox(fn, { tag = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'release-arm64-test-'));
  try {
    const repo = join(root, 'repo');
    mkdirSync(join(repo, 'scripts', 'release'), { recursive: true });
    for (const f of readdirSync(here)) {
      if (!f.endsWith('.test.mjs') && f !== 'scan-test-helpers.mjs') cpSync(join(here, f), join(repo, 'scripts', 'release', f));
    }
    for (const d of ['backend', 'frontend']) {
      mkdirSync(join(repo, d));
      writeFileSync(join(repo, d, 'Dockerfile'), 'FROM scratch\n');
    }
    writeFileSync(join(repo, 'CHANGELOG.md'), '# Changelog\n\n## [1.2.3] - 2026-11-01\n- first\n');
    const bin = join(root, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'docker'), FAKE_DOCKER);
    chmodSync(join(bin, 'docker'), 0o755);
    const log = join(root, 'docker.log');
    writeFileSync(log, '');
    const ident = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    const git = (...a) => spawnSync('git', a, { cwd: repo, encoding: 'utf8', env: { ...process.env, ...ident } });
    git('init', '-q', '-b', 'main');
    git('add', '-A');
    git('commit', '-q', '-m', 'init');
    if (tag) git('tag', '-a', 'v1.2.3', '-m', 'Release 1.2.3');
    const run = (args, env = {}) => spawnSync('bash', [join(repo, 'scripts', 'release', 'release-arm64.sh'), ...args], {
      cwd: repo, encoding: 'utf8',
      env: { PATH: `${bin}:${process.env.PATH}`, HOME: root, FAKE_LOG: log, ...ident, REGISTRY: REG, ...env },
    });
    return fn({ run, dockerLog: () => readFileSync(log, 'utf8'), ctx: n => readFileSync(`${log}.ctx.${n}`, 'utf8') });
  } finally { rmSync(root, { recursive: true, force: true }); }
}

const lines = (log, prefix) => log.split('\n').filter(l => l.startsWith(prefix));

test('refuses a version that is not semver', () => sandbox(t => {
  const r = t.run(['1.2']);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /semver/i);
  assert.equal(t.run([]).status, 2);
  assert.equal(t.dockerLog(), '');
}));

test('refuses when the tag does not exist and builds nothing', () => sandbox(t => {
  const r = t.run(['1.2.3']);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /v1\.2\.3/);
  assert.equal(lines(t.dockerLog(), 'build ').length, 0);
  assert.equal(lines(t.dockerLog(), 'push ').length, 0);
}, { tag: false }));

test('refuses when an amd64 image is not published and builds nothing', () => sandbox(t => {
  const r = t.run(['1.2.3'], { FAKE_NO_IMAGE: 'frontend' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /church-app-frontend:1\.2\.3/);
  assert.equal(lines(t.dockerLog(), 'build ').length, 0);
  assert.equal(lines(t.dockerLog(), 'push ').length, 0);
}));

test('happy path: two arm64 builds, two -arm64 pushes, two imagetools merges in that order', () => sandbox(t => {
  const r = t.run(['1.2.3']);
  assert.equal(r.status, 0, r.stderr);
  const log = t.dockerLog();
  const builds = lines(log, 'build ');
  assert.equal(builds.length, 2);
  for (const b of builds) {
    assert.match(b, /--platform linux\/arm64/);
    assert.match(b, /--build-arg APP_VERSION=1\.2\.3/);
    assert.match(b, /org\.opencontainers\.image\.version=1\.2\.3/);
  }
  const seq = log.split('\n').filter(l => /^(build |push |buildx image(tools) create)/.test(l)).map(l => l.split(' ')[0] + (l.startsWith('buildx') ? ' create' : ''));
  assert.deepEqual(seq, ['build', 'build', 'push', 'push', 'buildx create', 'buildx create']);
  assert.deepEqual(lines(log, 'push '), [`push ${REG}/church-app-backend:1.2.3-arm64`, `push ${REG}/church-app-frontend:1.2.3-arm64`]);
  const creates = lines(log, 'buildx imagetools create');
  assert.equal(creates.length, 2);
  for (const n of ['backend', 'frontend']) {
    const i = `${REG}/church-app-${n}`;
    assert.ok(creates.includes(`buildx imagetools create -t ${i}:1.2.3 ${i}:1.2.3 ${i}:1.2.3-arm64`), creates.join('\n'));
  }
  assert.match(r.stdout, /arm64/);
}));

test('the backend build gets the feed address and a copy of CHANGELOG.md; the frontend gets neither', () => sandbox(t => {
  const feed = 'https://feed.example.com/church-app-latest.json';
  const r = t.run(['1.2.3'], { UPDATE_FEED_URL: feed });
  assert.equal(r.status, 0, r.stderr);
  const builds = lines(t.dockerLog(), 'build ');
  const backend = builds.find(l => l.includes('church-app-backend'));
  const frontend = builds.find(l => l.includes('church-app-frontend'));
  assert.ok(backend.includes(`--build-arg UPDATE_FEED_URL=${feed}`), backend);
  assert.ok(!frontend.includes('UPDATE_FEED_URL'), frontend);
  assert.equal(t.ctx('backend').includes('CHANGELOG.md'), true);
  assert.equal(t.ctx('frontend').includes('CHANGELOG.md'), false);
}));

test('without UPDATE_FEED_URL the backend build gets an empty value, a warning is printed and the build goes on', () => sandbox(t => {
  const r = t.run(['1.2.3'], { UPDATE_FEED_URL: '' });
  assert.equal(r.status, 0, r.stderr);
  const backend = lines(t.dockerLog(), 'build ').find(l => l.includes('church-app-backend'));
  assert.match(backend, /--build-arg UPDATE_FEED_URL= /);
  assert.ok(r.stderr.includes('UPDATE_FEED_URL lipsește: imaginea nu va anunța versiunile noi.'), r.stderr);
  assert.equal(lines(t.dockerLog(), 'push ').length, 2);
}));

test('an image that is not arm64 after the build pushes nothing', () => sandbox(t => {
  const r = t.run(['1.2.3'], { FAKE_ARCH: 'amd64' });
  assert.notEqual(r.status, 0);
  assert.equal(lines(t.dockerLog(), 'push ').length, 0);
}));

test('a failed push leaves the version untouched and says to run again', () => sandbox(t => {
  const r = t.run(['1.2.3'], { FAKE_PUSH_FAIL: 'frontend' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /Rulați din nou/);
  assert.equal(lines(t.dockerLog(), 'buildx imagetools create').length, 0);
}));

test('already multi-arch on both images: says so, changes nothing', () => sandbox(t => {
  const r = t.run(['1.2.3'], { FAKE_ARM_ON: 'church-app' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /deja arm64/);
  const log = t.dockerLog();
  assert.equal(lines(log, 'build ').length, 0);
  assert.equal(lines(log, 'push ').length, 0);
  assert.equal(lines(log, 'buildx imagetools create').length, 0);
}));

test('when only one image already has arm64, only the other is built and merged', () => sandbox(t => {
  const r = t.run(['1.2.3'], { FAKE_ARM_ON: 'church-app-backend' });
  assert.equal(r.status, 0, r.stderr);
  const log = t.dockerLog();
  assert.equal(lines(log, 'build ').length, 1);
  assert.deepEqual(lines(log, 'push '), [`push ${REG}/church-app-frontend:1.2.3-arm64`]);
  assert.equal(lines(log, 'buildx imagetools create').length, 1);
}));

test('the workflows are named for their architecture and numbered in run order', () => {
  const prepare = readFileSync(join(repoRoot, '.github', 'workflows', 'release-prepare.yml'), 'utf8');
  assert.match(prepare, /^name: "Release 1: prepare \(dev\)"$/m);
  // dev accepts changes only through PRs: Release 1 pushes a release branch, never dev itself
  assert.doesNotMatch(prepare, /git push origin HEAD:dev/);
  assert.match(prepare, /--base dev --head "release\/\$VERSION"/);
  const openMain = readFileSync(join(repoRoot, '.github', 'workflows', 'release-open-main-pr.yml'), 'utf8');
  assert.match(openMain, /^name: "Release 1b: open the PR to main \(automatic\)"$/m);
  assert.match(openMain, /--base main --head dev/);
  const arm = readFileSync(join(repoRoot, '.github', 'workflows', 'release-arm64.yml'), 'utf8');
  const amd = readFileSync(join(repoRoot, '.github', 'workflows', 'release-amd64.yml'), 'utf8');
  assert.match(arm, /^name: "Release 3: ARM \(arm64\)"$/m);
  assert.match(amd, /^name: "Release 2: Intel\/AMD \(amd64\)"$/m);
  assert.match(arm, /runs-on: ubuntu-24\.04-arm/);
  assert.match(arm, /if: github\.ref == 'refs\/heads\/main'/);
  assert.match(arm, /group: release$/m);
  // setup-buildx-action would make a docker-container builder current and `docker build` would stop loading images
  assert.doesNotMatch(arm, /setup-buildx-action/);
});
