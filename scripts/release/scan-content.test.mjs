import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, symlinkSync, chmodSync } from 'node:fs';
import { brotliCompressSync, gzipSync, deflateSync } from 'node:zlib';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { scanTree } from './scan-terms.mjs';
import { runCli, withRoot, makeZip } from './scan-test-helpers.mjs';

test('reports a symlink whose target contains a term', () => {
  withRoot((root) => {
    symlinkSync('/srv/exemplu-oras/data', join(root, 'link'));
    const found = scanTree(root, ['exemplu oras']);
    assert.deepEqual(found.map((f) => [f.path, f.kind]), [['link', 'symlink']]);
  });
});

test('a term that is empty after the wildcard is refused', () => {
  withRoot((root) => {
    assert.throws(() => scanTree(root, ['*']), /empty/i);
    assert.throws(() => scanTree(root, ['*  ']), /empty/i);
    assert.throws(() => scanTree(root, ['']), /empty/i);
    assert.equal(runCli(root, '*\n').status, 2);
    assert.equal(runCli(root, 'exemplu\n*-\n').status, 2);
  });
});

test('matches a term across words and line breaks', () => {
  withRoot((root) => {
    writeFileSync(join(root, 'a.txt'), '// Exemplu\n//   Oraș is here');
    writeFileSync(join(root, 'b.txt'), 'exemplu-oras and EXEMPLU_ORAS');
    writeFileSync(join(root, 'c.txt'), 'exemplu\r\n\toras');
    const found = scanTree(root, ['exemplu oras']);
    assert.deepEqual(found.map((f) => f.path).sort(), ['a.txt', 'b.txt', 'c.txt']);
  });
  withRoot((root) => {
    mkdirSync(join(root, 'exemplu'));
    writeFileSync(join(root, 'exemplu', 'oras.txt'), 'x');
    const found = scanTree(root, ['exemplu oras']);
    assert.deepEqual(found.map((f) => [f.path, f.kind]), [['exemplu/oras.txt', 'name']]);
  });
});

test('finds a term in UTF-16 text', () => {
  withRoot((root) => {
    const text = 'Primăria Exemplu Oraș';
    const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
    const be = Buffer.from(le.subarray(2));
    be.swap16();
    writeFileSync(join(root, 'le.txt'), le);
    writeFileSync(join(root, 'be.txt'), Buffer.concat([Buffer.from([0xfe, 0xff]), be]));
    writeFileSync(join(root, 'odd.bin'), Buffer.concat([Buffer.from([7]), le.subarray(2)]));
    const found = scanTree(root, ['exemplu oras']);
    assert.deepEqual(found.map((f) => f.path).sort(), ['be.txt', 'le.txt', 'odd.bin']);
  });
});

test('finds a term inside gzip and zip content', () => {
  withRoot((root) => {
    writeFileSync(join(root, 'a.gz'), gzipSync('padding Exemplu Oras padding'));
    writeFileSync(join(root, 'b.zip'), makeZip([['dir/n.txt', 'padding Exemplu Oras padding']]));
    writeFileSync(join(root, 'c.zip'), makeZip([['exemplu-oras.txt', 'clean']]));
    writeFileSync(join(root, 'd.tgz'), gzipSync(gzipSync('Exemplu Oras')));
    writeFileSync(join(root, 'e.zip'), makeZip([['in.zip', makeZip([['x', 'Exemplu Oras']])]]));
    writeFileSync(join(root, 'clean.gz'), gzipSync('nothing'));
    const found = scanTree(root, ['exemplu oras']);
    assert.deepEqual([...new Set(found.map((f) => f.path.split('!')[0]))].sort(), ['a.gz', 'b.zip', 'c.zip', 'd.tgz', 'e.zip']);
    assert.ok(found.some((f) => f.path === 'c.zip!/exemplu-oras.txt' && f.kind === 'name'));
  });
});

test('finds a term in a binary file', () => {
  withRoot((root) => {
    writeFileSync(join(root, 'plain.bin'), Buffer.from('\0\0abc Exemplu Oras xyz\0\xff', 'latin1'));
    // Inside a zlib stream, like PDF or PNG text chunks.
    const z = Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from('xx'), deflateSync('see Exemplu Oras here'), Buffer.from([0, 9])]);
    writeFileSync(join(root, 'stream.bin'), z);
    // Deep inside a gzip stream that does not start at offset 0.
    writeFileSync(join(root, 'late.bin'), Buffer.concat([Buffer.alloc(100, 1), gzipSync('see Exemplu Oras here')]));
    const found = scanTree(root, ['exemplu oras']);
    assert.deepEqual([...new Set(found.map((f) => f.path.split('!')[0]))].sort(), ['late.bin', 'plain.bin', 'stream.bin']);
    assert.ok(found.some((f) => f.path.startsWith('stream.bin!zlib')));
  });
});

test('in binary data a plain term needs ASCII word edges and a star term is a substring', () => {
  withRoot((root) => {
    writeFileSync(join(root, 'glued.bin'), Buffer.from('\0\0abcExemplu Orasxyz\0\xff', 'latin1'));
    writeFileSync(join(root, 'highbyte.bin'), Buffer.from('\0\xe9Exemplu Oras\xe9\0', 'latin1'));
    assert.deepEqual(scanTree(root, ['exemplu oras']).map((f) => f.path), ['highbyte.bin']);
    assert.deepEqual(scanTree(root, ['*exemplu oras']).map((f) => f.path).sort(), ['glued.bin', 'highbyte.bin']);
  });
});

test('escaped, encoded and entity forms of a term are found', () => {
  withRoot((root) => {
    const cases = {
      a: '"salut\\nExemplu Oras\\n"',
      b: 'Exemplu\\nOras',
      c: '\\tExemplu Oras',
      d: 'Exemplu\\x20Oras',
      e: 'Exemplu%20Oras',
      f: 'Exemplu&nbsp;Oras',
      g: 'Exemplu Ora\\u0219',
      h: 'Exemplu%20Ora%C8%99',
      i: 'Exemplu&#32;Ora&#x219;',
      j: 'Exemplu Ora\\u{219}',
      k: '"x\\nExemplu\\ny"',
    };
    for (const [name, text] of Object.entries(cases)) writeFileSync(join(root, `${name}.txt`), text);
    writeFileSync(join(root, 'clean.txt'), 'Exemplu\\nSomething\\nOras');
    const found = scanTree(root, ['exemplu oras', 'exemplu']);
    const hit = (n) => found.some((f) => f.path === `${n}.txt`);
    for (const name of Object.keys(cases)) assert.ok(hit(name), `${name} not found`);
    assert.ok(!found.some((f) => f.path === 'clean.txt' && f.term === 'exemplu oras'));
  });
});

test('brotli, late gzip and overflowing streams are handled', () => {
  withRoot((root) => {
    writeFileSync(join(root, 'a.js.br'), brotliCompressSync('x Exemplu Oras x'));
    assert.deepEqual([...new Set(scanTree(root, ['exemplu oras']).map((f) => f.path.split('!')[0]))], ['a.js.br']);
  });
  withRoot((root) => {
    writeFileSync(join(root, 'bomb.gz'), gzipSync(Buffer.alloc(51 * 1024 * 1024)));
    const found = scanTree(root, ['exemplu']);
    assert.ok(found.some((f) => f.path.startsWith('bomb.gz') && f.kind === 'unscannable'));
  });
});

test('UTF-16 is detected by NUL bytes anywhere in the file', () => {
  withRoot((root) => {
    const tail = Buffer.from('Exemplu Oras', 'utf16le');
    writeFileSync(join(root, 'late.dat'), Buffer.concat([Buffer.alloc(20000, 0x20), tail]));
    assert.deepEqual(scanTree(root, ['exemplu oras']).map((f) => f.path), ['late.dat']);
  });
});

test('third-party packages are skipped by path, not by name', () => {
  withRoot((root) => {
    const pkg = (dir) => {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'package.json'), '{}');
      writeFileSync(join(dir, 'a.txt'), 'exemplu');
    };
    // Verified packages are skipped whether or not a package.json sits beside node_modules.
    pkg(join(root, 'node_modules', 'pkg'));
    pkg(join(root, 'node_modules', '@scope', 'pkg'));
    pkg(join(root, 'app', 'node_modules', 'pkg'));
    assert.deepEqual(scanTree(root, ['exemplu']), []);
  });
  withRoot((root) => {
    mkdirSync(join(root, 'node_modules', 'nopkg'), { recursive: true });
    writeFileSync(join(root, 'node_modules', 'nopkg', 'a.txt'), 'exemplu');
    mkdirSync(join(root, 'node_modules', '.bin'));
    writeFileSync(join(root, 'node_modules', '.bin', 'b.txt'), 'exemplu');
    mkdirSync(join(root, 'node_modules', '.cache', 'pkg'), { recursive: true });
    writeFileSync(join(root, 'node_modules', '.cache', 'pkg', 'package.json'), '{}');
    writeFileSync(join(root, 'node_modules', '.cache', 'pkg', 'c.txt'), 'exemplu');
    writeFileSync(join(root, 'node_modules', 'loose.txt'), 'exemplu');
    mkdirSync(join(root, 'src', 'dist'), { recursive: true });
    writeFileSync(join(root, 'src', 'dist', 'd.txt'), 'exemplu');
    mkdirSync(join(root, '.next'));
    writeFileSync(join(root, '.next', 'e.txt'), 'exemplu');
    mkdirSync(join(root, 'sub', '.git'), { recursive: true });
    writeFileSync(join(root, 'sub', '.git', 'f.txt'), 'exemplu');
    const found = scanTree(root, ['exemplu']);
    assert.deepEqual(found.map((f) => f.path).sort(), [
      '.next/e.txt', 'node_modules/.bin/b.txt', 'node_modules/.cache/pkg/c.txt', 'node_modules/loose.txt',
      'node_modules/nopkg/a.txt', 'src/dist/d.txt', 'sub/.git/f.txt',
    ]);
  });
});

test('a file over 50 MB is scanned, a term across chunks included', () => {
  withRoot((root) => {
    const big = Buffer.alloc(2048, 0x2e);
    Buffer.from(' exemplu oras ').copy(big, 506);
    writeFileSync(join(root, 'big.bin'), big);
    writeFileSync(join(root, 'clean.bin'), Buffer.alloc(2048, 0x2e));
    const found = scanTree(root, ['exemplu oras'], { maxBytes: 1024, chunkBytes: 512, overlap: 64 });
    assert.deepEqual(found.map((f) => [f.path, f.kind]), [['big.bin', 'content']]);
  });
  withRoot((root) => {
    // Real size: chunks of 32 MB, the term sits on the first boundary.
    const size = 51 * 1024 * 1024;
    const big = Buffer.alloc(size, 0x2e);
    Buffer.from(' exemplu oras ').copy(big, 32 * 1024 * 1024 - 6);
    writeFileSync(join(root, 'big.bin'), big);
    const res = runCli(root, 'exemplu oras\n');
    assert.equal(res.status, 1);
    assert.match(res.stdout, /big\.bin/);
    writeFileSync(join(root, 'big.bin'), Buffer.alloc(size, 0x2e));
    assert.equal(runCli(root, 'exemplu oras\n').status, 0);
  });
});

test('an oversize archive or an unreadable file fails the scan', () => {
  withRoot((root) => {
    writeFileSync(join(root, 'big.gz'), gzipSync(randomBytes(3000)));
    const found = scanTree(root, ['exemplu'], { maxBytes: 1024, chunkBytes: 512, overlap: 64 });
    assert.deepEqual(found.map((f) => [f.path, f.kind]), [['big.gz', 'unscannable']]);
  });
  withRoot((root) => {
    writeFileSync(join(root, 'locked.txt'), 'x');
    chmodSync(join(root, 'locked.txt'), 0);
    const found = scanTree(root, ['exemplu']);
    chmodSync(join(root, 'locked.txt'), 0o600);
    assert.deepEqual(found.map((f) => [f.path, f.kind]), [['locked.txt', 'unscannable']]);
  });
});

const CHUNKED = { maxBytes: 1024, chunkBytes: 512, overlap: 64 };

test('big files with compressed content never pass silently', () => {
  withRoot((root) => {
    const dots = Buffer.alloc(2000, 0x2e);
    // A deflated zip appended after a head that is not an archive.
    writeFileSync(join(root, 'tail-zip.bin'), Buffer.concat([dots, makeZip([['a.txt', 'x Exemplu Oras x']])]));
    // A zlib and a gzip stream that cross the chunk end, the term lies past it.
    const body = Buffer.concat([randomBytes(300), Buffer.from(' exemplu oras ')]);
    writeFileSync(join(root, 'cross-zlib.bin'), Buffer.concat([dots.subarray(0, 400), deflateSync(body), dots]));
    writeFileSync(join(root, 'cross-gzip.bin'), Buffer.concat([dots.subarray(0, 400), gzipSync(body), dots]));
    const found = scanTree(root, ['exemplu oras'], CHUNKED);
    for (const name of ['tail-zip.bin', 'cross-zlib.bin', 'cross-gzip.bin']) {
      assert.ok(found.some((f) => f.path.startsWith(name)), `${name} passed silently`);
    }
  });
});

test('a complete stream inside a big file is scanned, not rejected', () => {
  withRoot((root) => {
    const dots = Buffer.alloc(2000, 0x2e);
    writeFileSync(join(root, 'ok.bin'), Buffer.concat([dots.subarray(0, 100), deflateSync('a Exemplu Oras b'), dots]));
    writeFileSync(join(root, 'clean.bin'), Buffer.concat([dots.subarray(0, 100), deflateSync('nothing'), dots]));
    const found = scanTree(root, ['exemplu oras'], CHUNKED);
    assert.deepEqual([...new Set(found.map((f) => [f.path.split('!')[0], f.kind].join()))], ['ok.bin,content']);
  });
});

test('a package directory whose own name carries a term is still reported', () => {
  withRoot((root) => {
    const dir = join(root, 'node_modules', 'exemplu-pkg');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), '{}');
    const found = scanTree(root, ['exemplu']);
    assert.deepEqual(found.map((f) => [f.path, f.kind]), [['node_modules/exemplu-pkg', 'name']]);
  });
});
