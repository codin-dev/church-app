#!/usr/bin/env node
// CHANGELOG.md keeps a `## [Unreleased]` section at the top: every PR to dev adds its line there.
// Usage:
//   node scripts/release/changelog.mjs check <base-ref>        a PR that changes the app must add a line under Unreleased
//   node scripts/release/changelog.mjs stamp <X.Y.Z> <date>   Unreleased becomes `## [X.Y.Z] - date`, a new empty Unreleased goes on top
// Exit codes: 0 fine, 1 refused (the message says why), 2 wrong usage.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const UNRELEASED = '## [Unreleased]';

/** Paths whose change reaches people who install the app; tests do not */
export function needsEntry(path) {
  if (!/^(backend|frontend|deploy)\//.test(path)) return false;
  return !/(^deploy\/tests\/|\/__tests__\/|\.test\.[a-z]+$)/.test(path);
}

/** The lines under a `## ` heading that starts with `heading`, up to the next `## `; null when there is no such heading */
export function sectionLines(text, heading) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(heading));
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith('## '));
  return end === -1 ? rest : rest.slice(0, end);
}

/** Lines of text (not blank, not a heading) */
const content = (lines) => lines.filter((line) => /^\s*[^\s#]/.test(line));

/** A feature PR may include the stamp step if it also adds a new release note. */
export function preparedVersion(text) {
  const match = text.match(/^## \[Unreleased\]\r?\n\s*^## \[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}\r?$/m);
  return match && content(sectionLines(text, `## [${match[1]}]`) ?? []).length ? match[1] : null;
}

/** Lines of text under Unreleased in `head` that `base` did not have */
export function addedEntries(baseText, headText) {
  const before = new Set(content(sectionLines(baseText, UNRELEASED) ?? []).map((l) => l.trim()));
  const version = preparedVersion(headText);
  const heading = version && !sectionLines(baseText, `## [${version}]`) ? `## [${version}]` : UNRELEASED;
  return content(sectionLines(headText, heading) ?? []).filter((l) => !before.has(l.trim()));
}

/** The changelog with Unreleased renamed to the version, under a new empty Unreleased. Throws a Romanian message when it cannot */
export function stamp(text, version, date) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Versiunea „${version}” nu are forma X.Y.Z.`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Data „${date}” nu are forma AAAA-LL-ZZ.`);
  if (sectionLines(text, `## [${version}]`) !== null) throw new Error(`CHANGELOG.md are deja o secțiune pentru ${version}.`);
  const unreleased = sectionLines(text, UNRELEASED);
  if (unreleased === null) throw new Error(`CHANGELOG.md nu are secțiunea „${UNRELEASED}”.`);
  if (content(unreleased).length === 0) throw new Error(`Secțiunea „${UNRELEASED}” este goală: nu e nimic de publicat în ${version}.`);
  return text.replace(/^## \[Unreleased\].*$/m, `${UNRELEASED}\n\n## [${version}] - ${date}`);
}

function main(argv) {
  const [command, ...args] = argv;
  if (command === 'check' && args.length === 1) {
    const base = args[0];
    const changed = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { encoding: 'utf8' }).split('\n').filter(Boolean);
    const relevant = changed.filter(needsEntry);
    if (relevant.length === 0) {
      console.log('Nicio schimbare în aplicație: nu e nevoie de un rând în CHANGELOG.md.');
      return 0;
    }
    const baseText = execFileSync('git', ['show', `${base}:CHANGELOG.md`], { encoding: 'utf8' });
    const added = addedEntries(baseText, readFileSync('CHANGELOG.md', 'utf8'));
    if (added.length > 0) {
      console.log(`CHANGELOG.md: ${added.length} rând(uri) nou(i) pentru publicare.`);
      return 0;
    }
    console.error(`Eroare: PR-ul schimbă aplicația (${relevant.slice(0, 3).join(', ')}${relevant.length > 3 ? ', …' : ''}), dar nu adaugă niciun rând în CHANGELOG.md la „${UNRELEASED}”.`);
    console.error('Adăugați un rând despre ce se schimbă pentru cine instalează aplicația, sau puneți PR-ului eticheta no-changelog dacă nu are ce scrie.');
    return 1;
  }
  if (command === 'stamp' && args.length === 2) {
    try {
      writeFileSync('CHANGELOG.md', stamp(readFileSync('CHANGELOG.md', 'utf8'), args[0], args[1]));
    } catch (error) {
      console.error(`Eroare: ${error.message}`);
      return 1;
    }
    console.log(`CHANGELOG.md: „${UNRELEASED}” a devenit ${args[0]} (${args[1]}).`);
    return 0;
  }
  console.error('Folosire: changelog.mjs check <base-ref> | stamp <X.Y.Z> <AAAA-LL-ZZ>');
  return 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
