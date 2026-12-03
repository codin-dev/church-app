import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bundledChangelogPath, readChangelogFile, warnIfChangelogMissing } from '../bundledChangelog';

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

describe('warnIfChangelogMissing', () => {
  it('warns once for a release version without a bundled changelog', () => {
    const warn = vi.fn();
    warnIfChangelogMissing('1.5.0', warn, () => []);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("Bundled CHANGELOG.md not found: no 'what is new' notice");
  });

  it('stays quiet when the changelog is there or the build is not a release', () => {
    const warn = vi.fn();
    warnIfChangelogMissing('1.5.0', warn, () => [{ version: '1.5.0', notes: '- a' }]);
    warnIfChangelogMissing('dev', warn, () => []);
    expect(warn).not.toHaveBeenCalled();
  });

  it('never throws', () => {
    const warn = vi.fn();
    expect(() => warnIfChangelogMissing('1.5.0', warn, () => { throw new Error('boom'); })).not.toThrow();
  });
});
