#!/usr/bin/env node
// Adds a published release to the update feed: a public Gist file `church-app-latest.json` that the app reads to
// tell administrators and secretaries about new versions. Run by both "Release 2: Intel/AMD (amd64)" and
// "Release 3: ARM (arm64)": whichever runs first adds the version, the other finds it there and changes nothing.
// Usage: UPDATE_FEED_GIST_ID=<id> GH_TOKEN=<token with the gist scope> node scripts/release/update-feed.mjs <X.Y.Z>
// GH_TOKEN is required only in GitHub Actions; run locally, gh uses its own login.
// Order: read the gist file (stop, exit 0, when the version is already there) -> notes from CHANGELOG.md at the tag
// -> publish date from the GitHub Release -> build the feed -> scan it for forbidden terms -> PATCH the gist.
// Needs the GitHub CLI (gh). Exit codes: 0 done or already there, 1 refused (the message says why), 2 wrong usage.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sectionLines } from './changelog.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');

export const FEED_FILE = 'church-app-latest.json';
const MAX_RELEASES = 30;
const MAX_NOTES_CHARS = 20_000;
const MAX_FEED_BYTES = 100_000;

const parts = (v) => v.split('.').map(Number);
function compareVersions(a, b) {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** The feed with `entry` added (Romanian message when it is older than the newest one); null feed starts a new one */
export function addRelease(feed, entry) {
  const current = feed?.releases ?? [];
  const newest = current.reduce((best, r) => (best === null || compareVersions(r.version, best) > 0 ? r.version : best), null);
  if (newest !== null && compareVersions(entry.version, newest) < 0) {
    throw new Error(`Versiunea ${entry.version} este mai veche decât cea mai nouă din fișierul de noutăți (${newest}). Nu public nimic.`);
  }
  const index = current.findIndex((r) => r.version === entry.version);
  const releases = index === -1 ? [entry, ...current] : current.map((r, i) => (i === index ? entry : r));
  return { schemaVersion: 1, releases: releases.slice(0, MAX_RELEASES) };
}

const gh = (args, input, env = process.env) => {
  const r = spawnSync('gh', args, { encoding: 'utf8', input, env });
  if (r.error || r.status !== 0) throw new Error(`gh ${args.slice(0, 3).join(' ')} a eșuat: ${(r.stderr || r.error?.message || '').trim()}`);
  return r.stdout;
};

function notesFor(version) {
  let changelog;
  try {
    changelog = execFileSync('git', ['show', `v${version}:CHANGELOG.md`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch {
    throw new Error(`Nu pot citi CHANGELOG.md din tag-ul v${version}.`);
  }
  const lines = sectionLines(changelog, `## [${version}]`) ?? [];
  const notes = lines.filter((l) => l.trim() !== '').join('\n').trim();
  if (notes === '') throw new Error(`CHANGELOG.md din v${version} nu are o secțiune cu conținut pentru ${version}.`);
  if (notes.length >= MAX_NOTES_CHARS) throw new Error(`Notele pentru ${version} au ${notes.length} caractere; limita este sub ${MAX_NOTES_CHARS}. Nu public nimic.`);
  return notes;
}

function readFeed(gistId) {
  let gist;
  try {
    gist = JSON.parse(gh(['api', `gists/${gistId}`]));
  } catch (e) {
    throw new Error(`Nu pot citi Gist-ul ${gistId}: ${e.message}`);
  }
  const file = gist?.files?.[FEED_FILE];
  if (!file) return null;
  if (file.truncated || typeof file.content !== 'string') throw new Error(`Fișierul ${FEED_FILE} din Gist nu a venit întreg. Nu public nimic.`);
  try {
    const feed = JSON.parse(file.content);
    if (feed?.schemaVersion !== 1 || !Array.isArray(feed.releases)) throw new Error('forma');
    if (!feed.releases.every((r) => typeof r?.version === 'string' && /^\d+\.\d+\.\d+$/.test(r.version))) throw new Error('forma');
    return feed;
  } catch {
    throw new Error(`Fișierul ${FEED_FILE} din Gist nu este un fișier de noutăți valid. Nu îl suprascriu; reparați-l de mână.`);
  }
}

function scan(content) {
  const dir = mkdtempSync(join(tmpdir(), 'update-feed-'));
  try {
    writeFileSync(join(dir, FEED_FILE), content);
    const r = spawnSync('node', [join(here, 'scan-terms.mjs'), dir], { encoding: 'utf8' });
    // The scan output names the terms: it is never printed here
    if (r.status !== 0) {
      throw new Error('Verificarea termenilor interziși a oprit publicarea fișierului de noutăți. '
        + 'Rulați local `node scripts/release/scan-terms.mjs .` ca să vedeți unde apar.');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function main(argv) {
  if (argv.length !== 1) {
    console.error('Folosire: update-feed.mjs <X.Y.Z>');
    return 2;
  }
  const version = argv[0];
  try {
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Versiunea „${version}” nu are forma X.Y.Z.`);
    const gistId = process.env.UPDATE_FEED_GIST_ID;
    if (!gistId) throw new Error('Lipsește variabila UPDATE_FEED_GIST_ID (variabila depozitului cu id-ul Gist-ului).');
    if (process.env.GITHUB_ACTIONS && !process.env.GH_TOKEN) throw new Error('Lipsește GH_TOKEN: în workflow vine din secretul UPDATE_FEED_TOKEN (token cu permisiunea gist).');

    const existing = readFeed(gistId);
    if (existing?.releases.some((r) => r.version === version)) {
      console.log(`Fișierul de noutăți conține deja versiunea ${version}. Nu schimb nimic.`);
      return 0;
    }
    const notes = notesFor(version);
    // The gist token has no access to the private repository: the release is read with the workflow's own token
    const releaseEnv = process.env.GITHUB_TOKEN ? { ...process.env, GH_TOKEN: process.env.GITHUB_TOKEN } : process.env;
    const publishedAt = gh(['release', 'view', `v${version}`, '--json', 'publishedAt', '--jq', '.publishedAt'], undefined, releaseEnv).trim();
    if (!publishedAt) throw new Error(`Release-ul v${version} nu are dată de publicare.`);
    const feed = addRelease(existing, { version, publishedAt, notes });
    const content = `${JSON.stringify(feed, null, 2)}\n`;
    if (Buffer.byteLength(content, 'utf8') >= MAX_FEED_BYTES) throw new Error(`Fișierul de noutăți ar avea ${Buffer.byteLength(content, 'utf8')} octeți; limita este sub ${MAX_FEED_BYTES}. Nu public nimic.`);
    scan(content);
    gh(['api', '--method', 'PATCH', `gists/${gistId}`, '--input', '-'], JSON.stringify({ files: { [FEED_FILE]: { content } } }));
    console.log(`Fișierul de noutăți: ${version} adăugat (${feed.releases.length} versiuni în fișier).`);
    return 0;
  } catch (error) {
    console.error(`Eroare: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
