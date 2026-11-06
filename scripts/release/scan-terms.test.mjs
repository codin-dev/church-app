import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { normalize, scanTree } from './scan-terms.mjs';
import { script, tmp, runCli, withRoot } from './scan-test-helpers.mjs';

test('normalize strips diacritics and case', () => {
  assert.equal(normalize('Exemplu Oraș'), 'exemplu oras');
});

test('finds a term regardless of case and diacritics', () => {
  const root = tmp();
  writeFileSync(join(root, 'a.ts'), 'const x = "EXEMPLU ORAS";');
  const found = scanTree(root, ['Exemplu Oraș']);
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, 'content');
  assert.equal(found[0].path, 'a.ts');
  rmSync(root, { recursive: true, force: true });
});

test('finds a term inside a binary file', () => {
  const root = tmp();
  const bytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0]),
    Buffer.from('tEXt\0Exemplu Oras\0', 'latin1'),
    Buffer.from([0, 0xff, 0xfe]),
  ]);
  writeFileSync(join(root, 'logo.png'), bytes);
  const found = scanTree(root, ['exemplu oras']);
  assert.deepEqual(found.map((f) => f.kind), ['content']);
  rmSync(root, { recursive: true, force: true });
});

test('finds a term in a file name', () => {
  const root = tmp();
  writeFileSync(join(root, 'exemplu-logo.png'), 'x');
  const found = scanTree(root, ['exemplu']);
  assert.deepEqual(found.map((f) => [f.path, f.kind]), [['exemplu-logo.png', 'name']]);
  rmSync(root, { recursive: true, force: true });
});

test('skips package directories in node_modules and the root .git', () => {
  const root = tmp();
  mkdirSync(join(root, 'node_modules', 'pkg'), { recursive: true });
  writeFileSync(join(root, 'node_modules', 'pkg', 'package.json'), '{}');
  writeFileSync(join(root, 'node_modules', 'pkg', 'exemplu.txt'), 'exemplu');
  mkdirSync(join(root, '.git'));
  writeFileSync(join(root, '.git', 'exemplu.txt'), 'exemplu');
  assert.deepEqual(scanTree(root, ['exemplu']), []);
  rmSync(root, { recursive: true, force: true });
});

test('matches whole words only by default', () => {
  const root = tmp();
  writeFileSync(join(root, 'a.txt'), 'many pretzels here, and xtermy too');
  assert.deepEqual(scanTree(root, ['retz', 'term']), []);
  writeFileSync(join(root, 'b.txt'), 'the term, here');
  assert.equal(scanTree(root, ['term']).length, 1);
  rmSync(root, { recursive: true, force: true });
});

test('a term starting with * matches as a substring', () => {
  const root = tmp();
  writeFileSync(join(root, 'a.txt'), 'xtermy');
  const found = scanTree(root, ['*term']);
  assert.equal(found.length, 1);
  assert.equal(found[0].term, 'term');
  rmSync(root, { recursive: true, force: true });
});

test('exits 2 when the list is missing or empty', () => {
  const root = tmp();
  assert.equal(runCli(root, null).status, 2);
  assert.equal(runCli(root, '# only a comment\n\n').status, 2);
  rmSync(root, { recursive: true, force: true });
});

test('exits 0 on a clean tree and 1 on a match', () => {
  const root = tmp();
  writeFileSync(join(root, 'a.txt'), 'nothing here');
  assert.equal(runCli(root, 'exemplu\n').status, 0);
  writeFileSync(join(root, 'b.txt'), 'Exemplu');
  const res = runCli(root, 'exemplu\n');
  assert.equal(res.status, 1);
  assert.match(res.stdout, /b\.txt/);
  rmSync(root, { recursive: true, force: true });
});

test('a list file that is missing or empty fails the scan', () => {
  withRoot((root) => {
    assert.equal(runCli(root, null).status, 2);
    assert.equal(runCli(root, '').status, 2);
    assert.equal(runCli(root, '# c\n\n  \n').status, 2);
    assert.equal(runCli(root, '!some/path\n').status, 2);
    assert.throws(() => scanTree(root, []), /no terms/i);
  });
});

test('exceptions listed in the private file skip only that path', () => {
  withRoot((root) => {
    writeFileSync(join(root, 'a.bin'), 'exemplu');
    writeFileSync(join(root, 'b.bin'), 'exemplu');
    mkdirSync(join(root, 'vendor'));
    writeFileSync(join(root, 'vendor', 'c.txt'), 'exemplu');
    const res = runCli(root, 'exemplu\n!a.bin\n!vendor/\n');
    assert.equal(res.status, 1);
    assert.match(res.stdout, /b\.bin/);
    assert.doesNotMatch(res.stdout, /a\.bin|c\.txt/);
  });
});

test('paths that carry a term are masked in the output', () => {
  withRoot((root) => {
    writeFileSync(join(root, 'exemplu-logo.png'), 'x');
    mkdirSync(join(root, 'ok'));
    writeFileSync(join(root, 'ok', 'a.txt'), 'exemplu');
    const res = runCli(root, 'exemplu\n');
    assert.equal(res.status, 1);
    assert.doesNotMatch(res.stdout, /exemplu/i);
    assert.match(res.stdout, /ok\/a\.txt/);
  });
});

test('the number of excepted paths is printed and unused exceptions warn', () => {
  withRoot((root) => {
    writeFileSync(join(root, 'a.bin'), 'exemplu');
    const res = runCli(root, 'exemplu\n!a.bin\n!missing/\n');
    assert.equal(res.status, 0);
    assert.match(res.stderr, /1 excepted/);
    assert.match(res.stderr, /warning: exception #2 matched nothing/);
  });
});

test('scan-image.sh exits 2 for a missing image or no argument', () => {
  const sh = join(dirname(script), 'scan-image.sh');
  assert.equal(spawnSync('bash', [sh], { encoding: 'utf8' }).status, 2);
  const res = spawnSync('bash', [sh, 't1scan-does-not-exist:none'], { encoding: 'utf8' });
  assert.equal(res.status, 2);
});

test('several roots share the exceptions written relative to each root', () => {
  withRoot((root) => {
    for (const d of ['one', 'two']) {
      mkdirSync(join(root, d, 'bin'), { recursive: true });
      writeFileSync(join(root, d, 'bin', 'tool'), 'exemplu');
      writeFileSync(join(root, d, 'other'), 'exemplu');
    }
    const dir = tmp();
    const list = join(dir, 'terms.txt');
    writeFileSync(list, 'exemplu\n!bin/tool\n');
    const res = spawnSync('node', [script, join(root, 'one'), join(root, 'two')], {
      env: { ...process.env, FORBIDDEN_TERMS_FILE: list },
      encoding: 'utf8',
    });
    rmSync(dir, { recursive: true, force: true });
    assert.equal(res.status, 1);
    assert.equal(res.stdout.trim().split('\n').length, 2);
    assert.doesNotMatch(res.stdout, /tool/);
    assert.match(res.stderr, /2 excepted/);
  });
});
