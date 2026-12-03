import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { bundledChangelogPath, readChangelogFile } from '../bundledChangelog';

const dirs: string[] = [];
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'changelog-'));
  dirs.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('bundledChangelogPath', () => {
  it('resolves changelog/CHANGELOG.md in the nearest folder holding package.json (compiled layout)', () => {
    const root = tempDir();
    fs.writeFileSync(path.join(root, 'package.json'), '{}');
    const compiled = path.join(root, 'dist', 'src', 'services', 'releaseNotice');
    fs.mkdirSync(compiled, { recursive: true });
    expect(bundledChangelogPath(compiled)).toBe(path.join(root, 'changelog', 'CHANGELOG.md'));
  });

  it('resolves the same file from the source layout', () => {
    const root = tempDir();
    fs.writeFileSync(path.join(root, 'package.json'), '{}');
    const source = path.join(root, 'src', 'services', 'releaseNotice');
    fs.mkdirSync(source, { recursive: true });
    expect(bundledChangelogPath(source)).toBe(path.join(root, 'changelog', 'CHANGELOG.md'));
  });
});

describe('readChangelogFile', () => {
  it('parses the file, newest first', () => {
    const file = path.join(tempDir(), 'CHANGELOG.md');
    fs.writeFileSync(file, '# Changelog\n\n## [Unreleased]\n\n## [1.1.0]\n- b\n\n## [1.0.0]\n- a\n');
    expect(readChangelogFile(file)).toEqual([
      { version: '1.1.0', notes: '- b' },
      { version: '1.0.0', notes: '- a' },
    ]);
  });

  it('returns an empty list when the file is missing', () => {
    expect(readChangelogFile(path.join(tempDir(), 'missing.md'))).toEqual([]);
  });
});
