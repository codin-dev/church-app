import { readdirSync, rmSync } from 'fs';
import { join } from 'path';

export const DEFAULT_BACKUP_KEEP = 7;
const ARCHIVE = /^chapp-backup-(\d{8}T\d{6}Z)-[A-Za-z0-9]+\.tar\.gz$/;

/** BACKUP_KEEP as a whole number of at least 1; anything else falls back to the default */
export function parseKeep(value: string | undefined): number {
  // Digits only, no leading zero: "00" or "2.5" must not become 0 or 2
  return value !== undefined && /^[1-9][0-9]*$/.test(value) ? Number(value) : DEFAULT_BACKUP_KEEP;
}

/** The safety copy before a restore passes --no-prune: retention must not delete the archive that is about to be restored */
export function skipsPruning(argv: string[]): boolean {
  return argv.includes('--no-prune');
}

/** Newest first. The name starts with the UTC time, so name order is time order */
export function sortNewestFirst(names: string[]): string[] {
  const key = (name: string) => ARCHIVE.exec(name)?.[1] ?? '';
  return [...names].sort((a, b) => key(b).localeCompare(key(a)) || b.localeCompare(a));
}

/** Deletes all but the newest `keep` archives of the folder. The archive just made is never deleted. Returns the deleted names */
export function pruneArchives(dir: string, keep: number, justMade: string): string[] {
  const archives = sortNewestFirst(readdirSync(dir).filter(name => ARCHIVE.test(name)));
  const kept = new Set(archives.slice(0, keep));
  kept.add(justMade);
  const removed: string[] = [];
  for (const name of archives) {
    if (kept.has(name)) continue;
    rmSync(join(dir, name), { force: true });
    removed.push(name);
  }
  return removed;
}

/** Same as pruneArchives, but a failure is logged and ignored: a good backup is never discarded because of retention */
export function pruneSafely(dir: string, keep: number, justMade: string): string[] {
  try {
    return pruneArchives(dir, keep, justMade);
  } catch (error) {
    console.error(`Retention failed, the new backup is kept: ${(error as Error).message}`);
    return [];
  }
}

const PRE_UPDATE = /^chapp-preupdate-\d{8}T\d{6}Z-[A-Za-z0-9]+\.tar\.gz$/;

/** The copy before an update has its own name (chapp-preupdate-...): the retention above never matches it, so it cannot be deleted by a scheduled backup before a rollback needs it. It is also never pruned by its own run */
export function isPreUpdate(argv: string[]): boolean {
  return argv.includes('--pre-update');
}

/** The archive to keep for --drop-old-pre-update <name> */
export function dropKeepName(argv: string[]): string | undefined {
  const at = argv.indexOf('--drop-old-pre-update');
  return at >= 0 ? argv[at + 1] : undefined;
}

/** After a successful update: removes the earlier pre-update copies, keeping the one named. Returns the removed names */
export function dropOldPreUpdate(dir: string, keepName: string): string[] {
  if (!PRE_UPDATE.test(keepName)) throw new Error('Not a pre-update archive name');
  const removed: string[] = [];
  for (const name of readdirSync(dir)) {
    if (!PRE_UPDATE.test(name) || name === keepName) continue;
    rmSync(join(dir, name), { force: true });
    removed.push(name);
  }
  return removed;
}
