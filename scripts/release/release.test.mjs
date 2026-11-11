import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const REG = 'localhost:5000/org';

// Fakes on PATH: docker, npm, and node (scan-terms runs for real, `node --test` is only logged)
const FAKE_DOCKER = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_LOG"
case "$1" in
  manifest)
    if [ -n "\${FAKE_PUBLISHED:-}" ]; then echo '{"schemaVersion":2}'; exit 0; fi
    if [ -n "\${FAKE_MANIFEST_ERROR:-}" ]; then echo "denied: requested access to the resource is denied" >&2; exit 1; fi
    if [ -n "\${FAKE_MANIFEST_UNAUTH:-}" ]; then echo "unauthorized: authentication required" >&2; exit 1; fi
    if [ -n "\${FAKE_MANIFEST_NET:-}" ]; then echo "dial tcp: lookup registry.test: no such host" >&2; exit 1; fi
    if [ -n "\${FAKE_NOT_FOUND_WORD:-}" ]; then echo "page not found" >&2; exit 1; fi
    echo "manifest unknown" >&2; exit 1 ;;
  build) ctx="\${@: -1}"; echo "context $ctx" >> "$FAKE_LOG"; ls -A "$ctx" > "$FAKE_LOG.ctx.$(basename "$ctx")"; exit 0 ;;
  image) echo "\${FAKE_ARCH:-amd64}"; exit 0 ;;
  push) case "$2" in *"\${FAKE_PUSH_FAIL:-@@}"*) echo "push failed" >&2; exit 1 ;; esac; exit 0 ;;
  *) exit 0 ;;
esac
`;
const FAKE_NPM = `#!/usr/bin/env bash
printf 'npm %s (%s)\\n' "$*" "\${REQUIRE_PG:-}" >> "$FAKE_STEPS"
[ -z "\${FAKE_NPM_FAIL:-}" ] || exit 1
`;
const fakeNode = real => `#!/usr/bin/env bash
case "$1" in
  --test) printf 'node %s\\n' "$*" >> "$FAKE_STEPS"; [ -z "\${FAKE_NODE_TEST_FAIL:-}" ] || exit 1; exit 0 ;;
  *) exec "${real}" "$@" ;;
esac
`;
const fakeGit = real => `#!/usr/bin/env bash
if [ "$1" = ls-remote ] && [ -n "\${FAKE_GIT_WARN:-}" ]; then echo "warning: Permanently added host to known hosts" >&2; fi
exec "${real}" "$@"
`;
const FAKE_SCAN_IMAGE = `#!/usr/bin/env bash
printf 'scan %s\\n' "$1" >> "$FAKE_STEPS"
case "$1" in *"\${FAKE_SCAN_FAIL:-@@}"*) exit "\${FAKE_SCAN_RC:-1}" ;; esac
exit 0
`;

/** A scratch git clone with the release scripts and fakes first on PATH */
function sandbox(fn, { changelog = '# Changelog\n\n## [1.2.3] - 2026-11-01\n- first\n', terms = 'zzforbiddenzz\n', origin = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'release-test-'));
  try {
    const repo = join(root, 'repo');
    mkdirSync(join(repo, 'scripts', 'release'), { recursive: true });
    mkdirSync(join(repo, 'deploy'));
    for (const f of readdirSync(here)) {
      if (!f.endsWith('.test.mjs') && f !== 'scan-test-helpers.mjs') cpSync(join(here, f), join(repo, 'scripts', 'release', f));
    }
    cpSync(join(repoRoot, 'deploy', 'release.env'), join(repo, 'deploy', 'release.env'));
    for (const [d, f] of [['backend', 'Dockerfile'], ['frontend', 'Dockerfile'], ['frontend/src', 'a.test.ts'], ['deploy/tests', 'x.test.mjs']]) {
      mkdirSync(join(repo, d), { recursive: true });
      writeFileSync(join(repo, d, f), 'FROM scratch\n');
    }
    writeFileSync(join(repo, '.gitignore'), 'secret.env\n');
    writeFileSync(join(repo, 'README.md'), 'hello\n');
    if (changelog !== null) writeFileSync(join(repo, 'CHANGELOG.md'), changelog);
    // The sandbox copy of the image scan is a stub: the real one needs a Docker daemon
    writeFileSync(join(repo, 'scripts', 'release', 'scan-image.sh'), FAKE_SCAN_IMAGE);
    chmodSync(join(repo, 'scripts', 'release', 'scan-image.sh'), 0o755);
    const bin = join(root, 'bin');
    mkdirSync(bin);
    const realGit = spawnSync('bash', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
    for (const [n, body] of [['docker', FAKE_DOCKER], ['npm', FAKE_NPM], ['node', fakeNode(process.execPath)], ['git', fakeGit(realGit)]]) {
      writeFileSync(join(bin, n), body);
      chmodSync(join(bin, n), 0o755);
    }
    writeFileSync(join(root, 'terms.txt'), terms);
    const log = join(root, 'docker.log');
    const steps = join(root, 'steps.log');
    writeFileSync(log, '');
    writeFileSync(steps, '');
    const ident = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    const git = (...a) => spawnSync('git', a, { cwd: repo, encoding: 'utf8', env: { ...process.env, ...ident } });
    git('init', '-q', '-b', 'main');
    git('add', '-A');
    git('commit', '-q', '-m', 'init');
    writeFileSync(join(repo, 'secret.env'), 'ignored\n');
    const originDir = join(root, 'origin.git');
    if (origin) { spawnSync('git', ['init', '-q', '--bare', originDir]); git('remote', 'add', 'origin', originDir); git('push', '-q', 'origin', 'main'); }
    const run = (args, env = {}) => spawnSync('bash', [join(repo, 'scripts', 'release', 'release.sh'), ...args], {
      cwd: repo, encoding: 'utf8',
      env: {
        PATH: `${bin}:${process.env.PATH}`, HOME: root, FAKE_LOG: log, FAKE_STEPS: steps, FORBIDDEN_TERMS_FILE: join(root, 'terms.txt'),
        ...ident, REGISTRY: REG, ...env,
      },
    });
    return fn({ repo, root, run, git, originDir, dockerLog: () => readFileSync(log, 'utf8'), steps: () => readFileSync(steps, 'utf8'), ctx: n => readFileSync(`${log}.ctx.${n}`, 'utf8') });
  } finally { rmSync(root, { recursive: true, force: true }); }
}

const pushes = log => log.split('\n').filter(l => l.startsWith('push '));
const untouched = ({ dockerLog, git, steps }) => {
  assert.equal(pushes(dockerLog()).length, 0);
  assert.equal(git('tag').stdout.trim(), '');
};

test('refuses a version that is not semver', () => sandbox(t => {
  for (const bad of ['1.2', 'v1.2.3', '1.2.3-rc1', 'latest', '1.2.3; ls', '', '01.2.3']) {
    const r = t.run([bad]);
    assert.notEqual(r.status, 0, `accepted ${bad}`);
    assert.match(r.stderr, /semver/i);
  }
  assert.equal(t.run([]).status, 2);
  untouched(t);
}));

test('refuses a registry that does not match the strict pattern', () => sandbox(t => {
  for (const bad of ['Org/Upper', 'a b/c', 'x;ls/y', '-bad/org', 'ghcr.io', 'localhost:5000/org/', 'localhost:5000//org', '<registry>', '']) {
    const r = t.run(['1.2.3'], { REGISTRY: bad });
    assert.notEqual(r.status, 0, `accepted "${bad}"`);
    assert.match(r.stderr, /REGISTRY/);
  }
  assert.equal(t.dockerLog(), '');
}));

test('refuses a registry whose name is on the term list, without printing the term', () => sandbox(t => {
  const r = t.run(['1.2.3'], { REGISTRY: 'localhost:5000/zzforbiddenzz' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /neutr/i);
  assert.doesNotMatch(r.stderr + r.stdout, /zzforbiddenzz/);
  assert.equal(t.dockerLog(), '');
  untouched(t);
}));

test('a real registry always uses the default term list and prints its line count', () => sandbox(t => {
  let r = t.run(['1.2.3'], { REGISTRY: 'registry.test/org' });
  assert.notEqual(r.status, 0, 'the override list must be ignored; the default list is missing here');
  assert.match(r.stderr, /forbidden-terms|listă|lista/i);
  mkdirSync(join(t.root, '.config', 'chapp'), { recursive: true });
  writeFileSync(join(t.root, '.config', 'chapp', 'forbidden-terms.txt'), 'qqotherqq\n# c\nwwthirdww\n');
  r = t.run(['1.2.3'], { REGISTRY: 'registry.test/org', FORBIDDEN_TERMS_FILE: join(t.root, 'terms.txt') });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\b3\b.*(linii|line)|(linii|line).*\b3\b/);
  assert.doesNotMatch(r.stdout + r.stderr, /qqotherqq|wwthirdww/);
}));

test('refuses a dirty tree, untracked files included', () => sandbox(t => {
  writeFileSync(join(t.repo, 'README.md'), 'changed\n');
  assert.notEqual(t.run(['1.2.3']).status, 0);
  writeFileSync(join(t.repo, 'README.md'), 'hello\n');
  writeFileSync(join(t.repo, 'new-file.txt'), 'x');
  assert.notEqual(t.run(['1.2.3']).status, 0);
  untouched(t);
}));

test('refuses when CHANGELOG has no section for the version', () => sandbox(t => {
  const r = t.run(['1.2.4']);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /CHANGELOG/);
  assert.equal(t.steps(), '');
  untouched(t);
}));

test('refuses when the CHANGELOG section is empty', () => sandbox(t => {
  const r = t.run(['1.2.3']);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /CHANGELOG/);
}, { changelog: '# Changelog\n\n## [1.2.3] - 2026-11-01\n\n\n## [1.2.2] - 2026-10-01\n- older\n' }));

test('refuses when CHANGELOG is missing', () => sandbox(t => {
  assert.match(t.run(['1.2.3']).stderr, /CHANGELOG/);
}, { changelog: null }));

test('refuses when the tree scan finds a term', () => sandbox(t => {
  writeFileSync(join(t.repo, 'notes.txt'), 'this has zzforbiddenzz inside\n');
  t.git('add', '-A'); t.git('commit', '-q', '-m', 'term');
  const r = t.run(['1.2.3']);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /scan/i);
  assert.doesNotMatch(r.stderr + r.stdout, /zzforbiddenzz/);
  assert.doesNotMatch(t.dockerLog(), /build/);
  untouched(t);
}));

test('a missing term list stops the release', () => sandbox(t => {
  const r = t.run(['1.2.3'], { FORBIDDEN_TERMS_FILE: '/nonexistent/list.txt' });
  assert.notEqual(r.status, 0);
  assert.doesNotMatch(t.dockerLog(), /build/);
}));

test('the tagged tree is scanned before the first push', () => sandbox(t => {
  // The registry value is excepted from the first check; only the scan of the tagged commit can catch it
  const r = t.run(['1.2.3'], { REGISTRY: 'localhost:5000/zzforbiddenzz' });
  assert.notEqual(r.status, 0);
  untouched(t);
}, { terms: 'zzforbiddenzz\n!registry.txt\n' }));

test('refuses a version that is already published, and says to check by hand when the answer is unclear', () => sandbox(t => {
  let r = t.run(['1.2.3'], { FAKE_PUBLISHED: '1' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /deja publicat/);
  r = t.run(['1.2.3'], { FAKE_MANIFEST_ERROR: '1' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /manual/i);
  r = t.run(['1.2.3'], { FAKE_NOT_FOUND_WORD: '1' });
  assert.notEqual(r.status, 0, 'a loose "not found" is not proof that the version is free');
  assert.doesNotMatch(t.dockerLog(), /build/);
  untouched(t);
}));

test('refuses a version whose git tag exists locally or on origin', () => sandbox(t => {
  t.git('tag', 'v1.2.3');
  assert.match(t.run(['1.2.3']).stderr, /tag/i);
  t.git('push', '-q', 'origin', 'v1.2.3');
  t.git('tag', '-d', 'v1.2.3');
  const r = t.run(['1.2.3']);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /origin/);
  assert.equal(pushes(t.dockerLog()).length, 0);
}));

test('refuses when origin cannot be asked', () => sandbox(t => {
  t.git('remote', 'set-url', 'origin', join(t.root, 'missing.git'));
  const r = t.run(['1.2.3']);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /origin/);
  untouched(t);
}));

test('the default steps run: backend tests with a database, frontend and script node tests', () => sandbox(t => {
  const r = t.run(['1.2.3']);
  assert.equal(r.status, 0, r.stderr);
  const steps = t.steps();
  assert.match(steps, /npm test \(1\)/);
  assert.match(steps, /node --test .*frontend\/src\/a\.test\.ts/);
  assert.match(steps, /node --test .*deploy\/tests\/x\.test\.mjs/);
}));

test('a failing default step stops the release before any build', () => {
  for (const env of [{ FAKE_NPM_FAIL: '1' }, { FAKE_NODE_TEST_FAIL: '1' }]) {
    sandbox(t => {
      const r = t.run(['1.2.3'], env);
      assert.notEqual(r.status, 0);
      assert.doesNotMatch(t.dockerLog(), /build/);
      untouched(t);
    });
  }
});

test('the environment cannot replace a step', () => sandbox(t => {
  const r = t.run(['1.2.3'], { RELEASE_TEST_CMD: 'echo SKIPPED >> "$FAKE_STEPS"', RELEASE_BUILD_CMD: 'true', RELEASE_SCAN_IMAGE_CMD: 'true' });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(t.steps(), /SKIPPED/);
  assert.match(t.dockerLog(), /build/);
  assert.match(t.steps(), /scan /);
}));

test('images are built for linux/amd64 from an archive of the commit, so ignored files stay out', () => sandbox(t => {
  const r = t.run(['1.2.3']);
  assert.equal(r.status, 0, r.stderr);
  const builds = t.dockerLog().split('\n').filter(l => l.startsWith('build '));
  assert.equal(builds.length, 2);
  for (const b of builds) assert.match(b, /--platform linux\/amd64/);
  assert.doesNotMatch(t.dockerLog(), new RegExp(`context ${t.repo}/(backend|frontend)\\b`));
  assert.equal(t.ctx('backend').includes('Dockerfile'), true);
  assert.match(r.stdout, /arm64.*--from-source|--from-source.*arm64/s);
}));

test('the images carry the version and, for a GitHub origin, the source repository label', () => sandbox(t => {
  // origin keeps a GitHub address, rewritten to the local bare repo, so the label is computed from a real form
  t.git('config', `url.${t.originDir}.insteadOf`, 'https://github.com/exemplu/church-app.git');
  t.git('remote', 'set-url', 'origin', 'https://github.com/exemplu/church-app.git');
  const r = t.run(['1.2.3']);
  assert.equal(r.status, 0, r.stderr);
  const builds = t.dockerLog().split('\n').filter(l => l.startsWith('build '));
  assert.equal(builds.length, 2);
  for (const b of builds) {
    assert.match(b, /--label org\.opencontainers\.image\.version=1\.2\.3/);
    assert.match(b, /--label org\.opencontainers\.image\.source=https:\/\/github\.com\/exemplu\/church-app( |$)/);
  }
}));

test('both images are built with the version as APP_VERSION', () => sandbox(t => {
  const r = t.run(['1.2.3']);
  assert.equal(r.status, 0, r.stderr);
  const builds = t.dockerLog().split('\n').filter(l => l.startsWith('build '));
  assert.equal(builds.length, 2);
  for (const b of builds) assert.match(b, /--build-arg APP_VERSION=1\.2\.3( |$)/);
}));

test('without a GitHub origin there is no source label', () => sandbox(t => {
  const r = t.run(['1.2.3']);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(t.dockerLog(), /image\.source=/);
}));

test('an image that is not amd64 is not pushed', () => sandbox(t => {
  const r = t.run(['1.2.3'], { FAKE_ARCH: 'arm64' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /amd64/);
  untouched(t);
}));

test('refuses when an image scan finds a term or cannot run, and pushes nothing', () => {
  for (const env of [{ FAKE_SCAN_FAIL: 'frontend' }, { FAKE_SCAN_FAIL: 'backend' }, { FAKE_SCAN_FAIL: 'backend', FAKE_SCAN_RC: '2' }]) {
    sandbox(t => {
      const r = t.run(['1.2.3'], env);
      assert.notEqual(r.status, 0);
      untouched(t);
      assert.match(readFileSync(join(t.repo, 'deploy', 'release.env'), 'utf8'), /APP_VERSION=<version>/);
    });
  }
});

test('a failure on the second push says which image is out and how to recover; no tag', () => sandbox(t => {
  const r = t.run(['1.2.3'], { FAKE_PUSH_FAIL: 'backend' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /church-app-frontend:1\.2\.3/);
  assert.match(r.stderr, /Delete version|ștergeți versiunea/i);
  assert.match(r.stderr, /1\.2\.4|următoarea versiune/);
  assert.equal(t.git('tag').stdout.trim(), '');
}));

test('a failure on the first push says nothing was published', () => sandbox(t => {
  const r = t.run(['1.2.3'], { FAKE_PUSH_FAIL: 'frontend' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /nicio imagine|nimic/i);
  assert.equal(t.git('tag').stdout.trim(), '');
}));

test('pushes both images and tags the commit only after every check', () => sandbox(t => {
  const before = t.git('rev-parse', 'HEAD').stdout.trim();
  const r = t.run(['1.2.3']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(pushes(t.dockerLog()).sort(), [`push ${REG}/church-app-backend:1.2.3`, `push ${REG}/church-app-frontend:1.2.3`]);
  assert.match(t.steps(), new RegExp(`scan ${REG}/church-app-backend:1.2.3[\\s\\S]*scan ${REG}/church-app-frontend:1.2.3`));
  assert.equal(t.git('tag').stdout.trim(), 'v1.2.3');
  assert.match(readFileSync(join(t.repo, 'deploy', 'release.env'), 'utf8'), /^REGISTRY=<registry>$/m);
  assert.equal(t.git('rev-parse', 'HEAD').stdout.trim(), before, 'the branch did not move');
  const tagged = t.git('show', 'v1.2.3:deploy/release.env').stdout;
  assert.match(tagged, new RegExp(`^REGISTRY=${REG}$`, 'm'));
  assert.match(tagged, /^APP_VERSION=1\.2\.3$/m);
  assert.equal(t.git('status', '--porcelain').stdout, '');
  assert.equal(t.git('rev-parse', 'v1.2.3^').stdout.trim(), before);
  assert.doesNotMatch(t.dockerLog(), /^login/m);
  assert.match(r.stdout, /git push origin v1\.2\.3/);
  assert.equal(t.git('ls-remote', '--tags', 'origin').stdout, '', 'the script itself pushes no tag');
}));

test('release.sh and scan-image.sh are executable in git', () => {
  for (const f of ['release.sh', 'scan-image.sh']) {
    const mode = spawnSync('git', ['ls-files', '-s', `scripts/release/${f}`], { cwd: repoRoot, encoding: 'utf8' }).stdout;
    assert.match(mode, /^100755 /, f);
  }
  assert.ok(statSync(join(here, 'release.sh')).mode & 0o100);
  assert.ok(existsSync(join(here, 'release.sh')));
});

test('--first-publish accepts only a denied or unauthorized answer', () => {
  sandbox(t => {
    const r = t.run(['1.2.3'], { FAKE_MANIFEST_ERROR: '1' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /--first-publish/);
  });
  sandbox(t => {
    const r = t.run(['--first-publish', '1.2.3'], { FAKE_MANIFEST_ERROR: '1' });
    assert.equal(r.status, 0, r.stderr);
  });
  sandbox(t => {
    const r = t.run(['1.2.3', '--first-publish'], { FAKE_MANIFEST_UNAUTH: '1' });
    assert.equal(r.status, 0, r.stderr);
  });
  sandbox(t => {
    assert.notEqual(t.run(['--first-publish', '1.2.3'], { FAKE_MANIFEST_NET: '1' }).status, 0, 'a network error is not a first publish');
    untouched(t);
  });
  sandbox(t => {
    assert.notEqual(t.run(['--first-publish', '1.2.3'], { FAKE_PUBLISHED: '1' }).status, 0);
    untouched(t);
  });
});

test('--first-publish does not skip the other checks', () => sandbox(t => {
  writeFileSync(join(t.repo, 'README.md'), 'changed\n');
  const r = t.run(['--first-publish', '1.2.3'], { FAKE_MANIFEST_ERROR: '1' });
  assert.notEqual(r.status, 0);
  untouched(t);
}));

test('an ssh warning on stderr of ls-remote is not read as a tag', () => sandbox(t => {
  const r = t.run(['1.2.3'], { FAKE_GIT_WARN: '1' });
  assert.equal(r.status, 0, r.stderr);
}));

test('a term list that cannot be used has its own message', () => sandbox(t => {
  const r = t.run(['1.2.3']);
  assert.notEqual(r.status, 0);
  assert.doesNotMatch(r.stderr, /nu este acceptat/);
  assert.match(r.stderr, /listă|lista/i);
}, { terms: '# only a comment\n' }));

test('a CHANGELOG section with only a ### heading is empty', () => sandbox(t => {
  const r = t.run(['1.2.3']);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /CHANGELOG/);
}, { changelog: '# Changelog\n\n## [1.2.3] - 2026-11-01\n### Fixed\n\n' }));

test('backend tests are announced and a failure names the local test database', () => sandbox(t => {
  const ok = t.run(['1.2.3']);
  assert.match(ok.stdout, /bază de date locală de test/);
  const r = t.run(['1.2.4'], { FAKE_NPM_FAIL: '1' });
  assert.notEqual(r.status, 0);
}, { changelog: '# C\n\n## [1.2.3] - d\n- a\n\n## [1.2.4] - d\n- b\n' }));

test('a failing backend test run says the tests need a local test database', () => sandbox(t => {
  const r = t.run(['1.2.3'], { FAKE_NPM_FAIL: '1' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /bază de date locală de test/);
}));
