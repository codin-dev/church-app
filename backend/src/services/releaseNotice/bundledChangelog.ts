import fs from 'fs';
import path from 'path';
import { ChangelogSection, parseChangelog } from './changelog';

/**
 * The image ships the changelog at `<backend root>/changelog/CHANGELOG.md` (`/app/changelog/CHANGELOG.md`).
 * The backend root is the nearest folder holding package.json, so the same lookup works from
 * `dist/src/services/releaseNotice` (compiled) and `src/services/releaseNotice` (tests, tsx).
 */
export function bundledChangelogPath(startDir: string = __dirname): string {
  let dir = startDir;
  while (!fs.existsSync(path.join(dir, 'package.json'))) {
    const parent = path.dirname(dir);
    if (parent === dir) return path.join(startDir, 'changelog', 'CHANGELOG.md');
    dir = parent;
  }
  return path.join(dir, 'changelog', 'CHANGELOG.md');
}

/** Parsed sections of a changelog file, newest first; an empty list when it cannot be read. */
export function readChangelogFile(file: string): ChangelogSection[] {
  try {
    return parseChangelog(fs.readFileSync(file, 'utf8'));
  } catch {
    return [];
  }
}

let cached: ChangelogSection[] | null = null;

/** The changelog bundled with this build, read once. */
export function bundledChangelog(): ChangelogSection[] {
  if (cached === null) cached = readChangelogFile(bundledChangelogPath());
  return cached;
}
