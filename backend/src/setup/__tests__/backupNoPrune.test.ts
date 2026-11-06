import { describe, it, expect } from 'vitest';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { dropKeepName, dropOldPreUpdate, isPreUpdate, pruneArchives, skipsPruning } from '../backupRetention';

describe('skipsPruning', () => {
  it('is true only when --no-prune is among the arguments', () => {
    expect(skipsPruning(['--no-prune'])).toBe(true);
    expect(skipsPruning(['node', 'backup-run.js', '--no-prune'])).toBe(true);
    expect(skipsPruning([])).toBe(false);
    expect(skipsPruning(['--prune', 'no-prune'])).toBe(false);
  });
});

describe('pre-update copies', () => {
  const pre = (stamp: string) => `chapp-preupdate-${stamp}-abc123.tar.gz`;
  const normal = (stamp: string) => `chapp-backup-${stamp}-abc123.tar.gz`;

  it('are asked for with --pre-update, and retention never touches them', () => {
    expect(isPreUpdate(['--pre-update'])).toBe(true);
    expect(isPreUpdate(['--no-prune'])).toBe(false);
    const dir = mkdtempSync(join(tmpdir(), 'preupdate-'));
    try {
      const files = [pre('20250101T010000Z'), normal('20250102T010000Z'), normal('20250103T010000Z'), normal('20250104T010000Z')];
      for (const f of files) writeFileSync(join(dir, f), 'x');
      pruneArchives(dir, 1, files[3]);
      expect(readdirSync(dir).sort()).toEqual([files[3], files[0]]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('are removed except the one named, and nothing else is removed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'preupdate-'));
    try {
      const files = [pre('20250101T010000Z'), pre('20250102T010000Z'), normal('20250101T010000Z')];
      for (const f of files) writeFileSync(join(dir, f), 'x');
      expect(dropOldPreUpdate(dir, files[1])).toEqual([files[0]]);
      expect(readdirSync(dir).sort()).toEqual([files[2], files[1]]);
      expect(() => dropOldPreUpdate(dir, '../x')).toThrow();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('read the name to keep from the command line', () => {
    expect(dropKeepName(['--drop-old-pre-update', 'a.tar.gz'])).toBe('a.tar.gz');
    expect(dropKeepName(['--pre-update'])).toBeUndefined();
  });
});
