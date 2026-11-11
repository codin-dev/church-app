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
  build) echo "context \${@: -1}" >> "$FAKE_LOG"; exit 0 ;;
  image) echo "\${FAKE_ARCH:-arm64}"; exit 0 ;;
  push) case "$2" in *"\${FAKE_PUSH_FAIL:-@@}"*) echo "push failed" >&2; exit 1 ;; esac; exit 0 ;;
  *) exit 0 ;;
esac
`;
const FAKE_SCAN_IMAGE = `#!/usr/bin/env bash
printf 'scan %s\\n' "$1" >> "$FAKE_LOG"
case "$1" in *"\${FAKE_SCAN_FAIL:-@@}"*) exit 1 ;; esac
exit 0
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
    writeFileSync(join(repo, 'scripts', 'release', 'scan-image.sh'), FAKE_SCAN_IMAGE);
    chmodSync(join(repo, 'scripts', 'release', 'scan-image.sh'), 0o755);
    const bin = join(root, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'docker'), FAKE_DOCKER);
    chmodSync(join(bin, 'docker'), 0o755);
    writeFileSync(join(root, 'terms.txt'), 'zzforbiddenzz\n');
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
      env: { PATH: `${bin}:${process.env.PATH}`, HOME: root, FAKE_LOG: log, FORBIDDEN_TERMS_FILE: join(root, 'terms.txt'), ...ident, REGISTRY: REG, ...env },
    });
    return fn({ run, dockerLog: () => readFileSync(log, 'utf8') });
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

test('happy path: two arm64 builds, two scans, two -arm64 pushes, two imagetools merges in that order', () => sandbox(t => {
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
  assert.equal(lines(log, 'scan ').length, 2);
  const seq = log.split('\n').filter(l => /^(build |scan |push |buildx image(tools) create)/.test(l)).map(l => l.split(' ')[0] + (l.startsWith('buildx') ? ' create' : ''));
  assert.deepEqual(seq, ['build', 'build', 'scan', 'scan', 'push', 'push', 'buildx create', 'buildx create']);
  assert.deepEqual(lines(log, 'push '), [`push ${REG}/church-app-backend:1.2.3-arm64`, `push ${REG}/church-app-frontend:1.2.3-arm64`]);
  const creates = lines(log, 'buildx imagetools create');
  assert.equal(creates.length, 2);
  for (const n of ['backend', 'frontend']) {
    const i = `${REG}/church-app-${n}`;
    assert.ok(creates.includes(`buildx imagetools create -t ${i}:1.2.3 ${i}:1.2.3 ${i}:1.2.3-arm64`), creates.join('\n'));
  }
  assert.match(r.stdout, /arm64/);
}));

test('a failed scan pushes nothing', () => sandbox(t => {
  const r = t.run(['1.2.3'], { FAKE_SCAN_FAIL: 'backend' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /Nu public nimic/);
  assert.equal(lines(t.dockerLog(), 'push ').length, 0);
  assert.equal(lines(t.dockerLog(), 'buildx imagetools create').length, 0);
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
