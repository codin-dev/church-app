#!/usr/bin/env node
// Reads an `npm audit --json` report and the repo's `.npm-audit-ignore`
// allowlist, then reports critical/high counts with the allowlisted
// advisories excluded. See `.npm-audit-ignore` for what's on the list and
// why - this script only implements the filtering, it doesn't decide what
// belongs on the list.
//
// Usage: node check-npm-audit.js <audit-results.json> <ignore-file>
// Exits 1 if any non-ignored critical/high vulnerability remains.

const fs = require('fs');

const [, , auditPath, ignorePath] = process.argv;
if (!auditPath || !ignorePath) {
  console.error('Usage: check-npm-audit.js <audit-results.json> <ignore-file>');
  process.exit(2);
}

const audit = JSON.parse(fs.readFileSync(auditPath, 'utf8'));

const ignoredIds = new Set();
if (fs.existsSync(ignorePath)) {
  for (const rawLine of fs.readFileSync(ignorePath, 'utf8').split('\n')) {
    const line = rawLine.split('#')[0].trim();
    if (line) ignoredIds.add(line);
  }
}

const vulnerabilities = audit.vulnerabilities || {};

// A package's vulnerability is ignored if every advisory reachable from it
// (directly, or transitively through packages that only carry other
// packages' advisories) is on the allowlist.
const memo = new Map();
function isIgnored(name, seen = new Set()) {
  if (memo.has(name)) return memo.get(name);
  if (seen.has(name)) return true; // cycle guard: treat as ignored, not a source of new advisories
  seen.add(name);

  const entry = vulnerabilities[name];
  if (!entry) return true;

  const result = entry.via.every((via) => {
    if (typeof via === 'string') return isIgnored(via, seen);
    return ignoredIds.has(extractGhsaId(via.url));
  });

  memo.set(name, result);
  return result;
}

function extractGhsaId(url) {
  const match = /GHSA-[a-zA-Z0-9-]+/.exec(url || '');
  return match ? match[0] : null;
}

const counts = { critical: 0, high: 0, moderate: 0, low: 0 };
const suppressed = [];
const blocking = [];

for (const [name, entry] of Object.entries(vulnerabilities)) {
  if (!['critical', 'high', 'moderate', 'low'].includes(entry.severity)) continue;
  if (isIgnored(name)) {
    if (entry.severity === 'critical' || entry.severity === 'high') suppressed.push(name);
    continue;
  }
  counts[entry.severity] += 1;
  if (entry.severity === 'critical' || entry.severity === 'high') blocking.push(name);
}

if (suppressed.length) {
  console.log(`Allowlisted (see .npm-audit-ignore): ${suppressed.join(', ')}`);
}
if (blocking.length) {
  console.log(`Blocking: ${blocking.join(', ')}`);
}

console.log(JSON.stringify(counts));

if (counts.critical > 0 || counts.high > 0) {
  process.exit(1);
}
