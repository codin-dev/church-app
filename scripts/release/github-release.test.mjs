import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

// Fake gh: records calls, answers `repo view`, `release view` (exists or not), `release create` (copies the asset
// to $FAKE_OUT) and `api .../releases/tags/<tag>` (one asset with id 42).
const FAKE_GH = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_LOG"
case "$1 $2" in
  "repo view") echo "exemplu/church-app" ;;
  "release view") [ -n "\${FAKE_RELEASE_EXISTS:-}" ] && exit 0; exit 1 ;;
  "release create") cp "$4" "$FAKE_OUT"; exit 0 ;;
  "api repos/exemplu/church-app/releases/tags/"*) echo 42 ;;
  *) exit 1 ;;
esac
`;

const git = (cwd, ...args) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};

function fixture({ releaseEnv = 'REGISTRY=ghcr.io/exemplu\nAPP_VERSION=1.2.3\n', pushTag = true, extra, omit } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ghrel-'));
  const repo = join(dir, 'repo');
  const origin = join(dir, 'origin.git');
  mkdirSync(join(repo, 'scripts', 'release'), { recursive: true });
  for (const f of ['github-release.sh', 'scan-terms.mjs', 'scan-content.mjs']) cpSync(join(here, f), join(repo, 'scripts', 'release', f));
  mkdirSync(join(repo, 'deploy', 'tests'), { recursive: true });
  writeFileSync(join(repo, 'deploy', 'install.sh'), '#!/usr/bin/env bash\necho install\n');
  chmodSync(join(repo, 'deploy', 'install.sh'), 0o755);
  // The Coolify path of the archive: the compose file and the script that fills it from release.env
  writeFileSync(join(repo, 'deploy', 'compose.coolify.yml'), 'services: {}\n');
  writeFileSync(join(repo, 'deploy', 'coolify-compose.sh'), '#!/usr/bin/env bash\necho compose\n');
  chmodSync(join(repo, 'deploy', 'coolify-compose.sh'), 0o755);
  if (omit) rmSync(join(repo, 'deploy', omit));
  writeFileSync(join(repo, 'deploy', 'tests', 'x.test.mjs'), '// test\n');
  writeFileSync(join(repo, 'deploy', 'release.env'), 'REGISTRY=<registry>\n');
  writeFileSync(join(repo, 'CHANGELOG.md'), '# Changelog\n\n## [1.2.3] - 2026-11-06\n\nFirst version.\n');
  if (extra) writeFileSync(join(repo, 'deploy', 'notes.txt'), extra);
  git(dir, 'init', '-q', '--bare', origin);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.email', 't@example.com');
  git(repo, 'config', 'user.name', 't');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'base');
  git(repo, 'remote', 'add', 'origin', origin);
  // The tagged commit carries the real release.env, as release.sh makes it
  writeFileSync(join(repo, 'deploy', 'release.env'), releaseEnv);
  git(repo, 'commit', '-qam', 'release: 1.2.3');
  git(repo, 'tag', '-a', 'v1.2.3', '-m', 'Release 1.2.3');
  git(repo, 'reset', '-q', '--hard', 'HEAD~1');
  if (pushTag) git(repo, 'push', '-q', 'origin', 'v1.2.3');
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'gh'), FAKE_GH);
  chmodSync(join(bin, 'gh'), 0o755);
  writeFileSync(join(dir, 'terms.txt'), 'zzqxforbidden\n');
  return { dir, repo, bin };
}

function run(fx, env = {}) {
  const r = spawnSync('bash', ['scripts/release/github-release.sh', '1.2.3'], {
    cwd: fx.repo,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${fx.bin}:${process.env.PATH}`,
      FAKE_LOG: join(fx.dir, 'gh.log'),
      FAKE_OUT: join(fx.dir, 'asset.tar.gz'),
      FORBIDDEN_TERMS_FILE: join(fx.dir, 'terms.txt'),
      ...env,
    },
  });
  const log = existsSync(join(fx.dir, 'gh.log')) ? readFileSync(join(fx.dir, 'gh.log'), 'utf8') : '';
  return { ...r, log };
}

test('creates the release with the deploy folder of the tag and prints the asset address', () => {
  const fx = fixture();
  try {
    const r = run(fx);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.log, /^release create v1\.2\.3 \S+church-app-deploy-1\.2\.3\.tar\.gz --repo exemplu\/church-app --verify-tag --title 1\.2\.3 --notes-file /m);
    assert.match(r.stdout, /https:\/\/api\.github\.com\/repos\/exemplu\/church-app\/releases\/assets\/42/);
    const out = join(fx.dir, 'unpacked');
    mkdirSync(out);
    assert.equal(spawnSync('tar', ['-xzf', join(fx.dir, 'asset.tar.gz'), '-C', out]).status, 0);
    assert.equal(readFileSync(join(out, 'deploy', 'release.env'), 'utf8'), 'REGISTRY=ghcr.io/exemplu\nAPP_VERSION=1.2.3\n');
    assert.ok(existsSync(join(out, 'deploy', 'install.sh')));
    assert.ok(existsSync(join(out, 'deploy', 'compose.coolify.yml')));
    assert.ok(existsSync(join(out, 'deploy', 'coolify-compose.sh')));
    assert.ok(!existsSync(join(out, 'deploy', 'tests')), 'the tests stay out of the archive');
    assert.ok(!existsSync(join(out, 'CHANGELOG.md')), 'only deploy/ is in the archive');
  } finally { rmSync(fx.dir, { recursive: true, force: true }); }
});

test('refuses a tag that is not on GitHub', () => {
  const fx = fixture({ pushTag: false });
  try {
    const r = run(fx);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Tag-ul v1\.2\.3 nu este pe GitHub/);
    assert.doesNotMatch(r.log, /release create/);
  } finally { rmSync(fx.dir, { recursive: true, force: true }); }
});

test('refuses a tag whose release.env still holds placeholders', () => {
  const fx = fixture({ releaseEnv: 'REGISTRY=<registry>\nAPP_VERSION=1.2.3\n' });
  try {
    const r = run(fx);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /valori de completat/);
    assert.doesNotMatch(r.log, /release create/);
  } finally { rmSync(fx.dir, { recursive: true, force: true }); }
});

test('refuses an archive without the Coolify compose file or the script that fills it', () => {
  for (const omit of ['compose.coolify.yml', 'coolify-compose.sh']) {
    const fx = fixture({ omit });
    try {
      const r = run(fx);
      assert.equal(r.status, 1, omit);
      assert.match(r.stderr, new RegExp(`Arhiva nu conține deploy/${omit.replace('.', '\\.')}`));
      assert.doesNotMatch(r.log, /release create/);
    } finally { rmSync(fx.dir, { recursive: true, force: true }); }
  }
});

test('never overwrites an existing release', () => {
  const fx = fixture();
  try {
    const r = run(fx, { FAKE_RELEASE_EXISTS: '1' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /există deja/);
    assert.doesNotMatch(r.log, /release create/);
  } finally { rmSync(fx.dir, { recursive: true, force: true }); }
});

test('refuses an archive with a forbidden term', () => {
  const fx = fixture({ extra: 'zzqxforbidden\n' });
  try {
    const r = run(fx);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /termeni interziși/);
    assert.doesNotMatch(r.log, /release create/);
  } finally { rmSync(fx.dir, { recursive: true, force: true }); }
});
