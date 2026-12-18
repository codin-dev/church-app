#!/usr/bin/env node
// Scans a source tree for forbidden terms (names, content, binaries, archives).
// Usage: node scripts/release/scan-terms.mjs [root...]
// Exit codes: 0 clean, 1 matches or unscannable files, 2 term list missing,
// empty or invalid. The private list holds terms, `*term` (substring) and
// `!path` (a path or `dir/` prefix excepted from the scan).
import { createHash } from 'node:crypto';
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, readlinkSync, constants, fstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_BYTES, compileTerm, findEocd, matches, normalize, scanBuffer, squash } from './scan-content.mjs';

export { normalize };

const ROOT_EXCLUDED = new Set(['.git', '.superpowers']);

export function parseList(text) {
  const terms = [];
  const exceptions = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    if (line.startsWith('!')) {
      exceptions.push(line.slice(1).trim());
      return;
    }
    try {
      compileTerm(line);
    } catch (e) {
      throw new Error(`${e.message} (list line ${index + 1})`);
    }
    terms.push(line);
  });
  return { terms, exceptions };
}

const exceptionMatches = (path, x) =>
  path === x ||
  (x.endsWith('/') ? path.startsWith(x) : path.startsWith(`${x}/`) || path.startsWith(`${x}!`));

const CONTAINER_MAGIC = [
  [0x50, 0x4b, 3, 4],
  [0x42, 0x5a, 0x68],
  [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0],
  [0x28, 0xb5, 0x2f, 0xfd],
  [0x1f, 0x8b],
];

// Reads a big file in overlapping chunks so a term across a boundary is seen.
// Compressed containers cannot be streamed here and fail the scan.
function scanLarge(fd, size, rel, terms, findings, { chunkBytes, overlap }) {
  const head = Buffer.alloc(8);
  readSync(fd, head, 0, 8, 0);
  if (rel.endsWith('.br') || CONTAINER_MAGIC.some((m) => m.every((b, i) => head[i] === b))) {
    findings.push({ path: rel, term: '-', kind: 'unscannable' });
    return;
  }
  const tailLen = Math.min(size, 65557);
  const tail = Buffer.alloc(tailLen);
  readSync(fd, tail, 0, tailLen, size - tailLen);
  if (tailLen >= 22 && findEocd(tail) !== -1) {
    findings.push({ path: rel, term: '-', kind: 'unscannable' });
    return;
  }
  const found = [];
  const step = Math.max(1, chunkBytes - overlap);
  for (let pos = 0; pos < size; pos += step) {
    const len = Math.min(chunkBytes, size - pos);
    const buf = Buffer.alloc(len);
    let got = 0;
    while (got < len) {
      const n = readSync(fd, buf, got, len - got, pos + got);
      if (n === 0) throw new Error('short read');
      got += n;
    }
    scanBuffer(buf, terms, rel, 0, found, { skipFrom: pos + len >= size ? Infinity : len - overlap });
    if (pos + len >= size) break;
  }
  const seen = new Set();
  for (const f of found) {
    const key = `${f.term}\0${f.kind}\0${f.path}`;
    if (!seen.has(key)) {
      seen.add(key);
      findings.push(f);
    }
  }
}

// A third-party package: a directory with its own package.json directly inside
// node_modules (or inside an @scope directory there). Dot-directories such as
// .bin and .cache are never skipped. The rule is the same wherever the tree is.
function isPackageDir(parent, entry, full) {
  if (!entry.isDirectory() || entry.name.startsWith('.')) return false;
  const parentName = basename(parent);
  const inModules =
    parentName === 'node_modules' ||
    (parentName.startsWith('@') && basename(join(parent, '..')) === 'node_modules');
  return inModules && existsSync(join(full, 'package.json'));
}

// options.stats, when given, receives { excepted, unused } (unused: 1-based exception positions).
export function scanTree(root, termList, options = {}) {
  const { maxBytes = MAX_BYTES, chunkBytes = 32 * 1024 * 1024, overlap = 1024 * 1024, exceptions = [], stats } = options;
  if (termList.length === 0) throw new Error('No terms to scan for');
  const terms = termList.map(compileTerm);
  const findings = [];
  const used = new Set();
  let pruned = 0;
  const nameHits = (p) => new Set(terms.filter((t) => matches(squash(p), t)).map((t) => t.label));
  const excepted = (path) => {
    let hit = false;
    exceptions.forEach((x, i) => {
      if (exceptionMatches(path, x)) {
        used.add(i);
        hit = true;
      }
    });
    return hit;
  };

  const walk = (dir, parentHits) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (dir === root && ROOT_EXCLUDED.has(entry.name)) continue;
      const rel = relative(root, full);
      const hits = nameHits(rel);
      for (const t of terms) {
        if (hits.has(t.label) && !parentHits.has(t.label)) findings.push({ path: rel, term: t.label, kind: 'name' });
      }
      if (isPackageDir(dir, entry, full)) continue;
      if (entry.isDirectory()) {
        if (excepted(`${rel}/`)) {
          pruned++;
          continue;
        }
        walk(full, hits);
      } else if (entry.isSymbolicLink()) {
        const target = squash(readlinkSync(full));
        for (const t of terms) if (matches(target, t)) findings.push({ path: rel, term: t.label, kind: 'symlink' });
      } else if (entry.isFile()) {
        try {
          const fd = openSync(full, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
          try {
            const info = fstatSync(fd);
            if (!info.isFile()) throw new Error('Expected a regular file');
            if (info.size > maxBytes) scanLarge(fd, info.size, rel, terms, findings, { chunkBytes, overlap });
            else scanBuffer(readFileSync(fd), terms, rel, 0, findings);
          } finally {
            closeSync(fd);
          }
        } catch {
          findings.push({ path: rel, term: '-', kind: 'unscannable' });
        }
      } else {
        findings.push({ path: rel, term: '-', kind: 'unscannable' });
      }
    }
  };

  walk(root, new Set());
  const kept = findings.filter((f) => !excepted(f.path));
  if (stats) {
    stats.excepted = findings.length - kept.length + pruned;
    stats.unused = exceptions.map((_, i) => i + 1).filter((n) => !used.has(n - 1));
  }
  return kept;
}

// A path that carries a term is never printed; its hash stands in for it.
export function displayPath(path, termList) {
  const s = squash(path);
  const bears = termList.map(compileTerm).some((t) => matches(s, t));
  return bears ? `<masked ${createHash('sha1').update(path).digest('hex').slice(0, 8)}>` : path;
}

function main() {
  const roots = process.argv.length > 2 ? process.argv.slice(2).map((r) => resolve(r)) : [resolve('.')];
  const file =
    process.env.FORBIDDEN_TERMS_FILE ?? join(homedir(), '.config', 'chapp', 'forbidden-terms.txt');
  let list;
  try {
    list = parseList(readFileSync(file, 'utf8'));
  } catch (e) {
    console.error(`Term list unreadable or invalid: ${file} (${e.message})`);
    process.exit(2);
  }
  if (list.terms.length === 0) {
    console.error(`Term list missing or empty: ${file}`);
    process.exit(2);
  }
  // Several roots (an image's flattened filesystem and each layer) share one
  // set of exceptions, written relative to the root of each.
  let unused = list.exceptions.map((_, i) => i + 1);
  let excepted = 0;
  const findings = [];
  for (const root of roots) {
    const stats = {};
    for (const f of scanTree(root, list.terms, { exceptions: list.exceptions, stats })) {
      findings.push({ ...f, path: roots.length > 1 ? `${root}:${f.path}` : f.path, rel: f.path });
    }
    excepted += stats.excepted;
    unused = unused.filter((n) => stats.unused.includes(n));
  }
  // Print the position in the list, never the term itself, so logs stay clean.
  const position = (label) => list.terms.findIndex((t) => (t.startsWith('*') ? t.slice(1) : t) === label) + 1;
  for (const f of findings) console.log(`${roots.length > 1 ? `${f.path.slice(0, f.path.length - f.rel.length)}${displayPath(f.rel, list.terms)}` : displayPath(f.rel, list.terms)}\t${f.term === '-' ? '-' : `#${position(f.term)}`}\t${f.kind}`);
  for (const n of unused) console.error(`warning: exception #${n} matched nothing`);
  console.error(`${excepted} excepted path(s)`);
  console.error(`${findings.length} match(es)`);
  process.exit(findings.length ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
