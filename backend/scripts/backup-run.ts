import { join } from 'path';
import { pool } from '../src/config/database';
import { BACKUP_BUSY_EXIT_CODE, BACKUP_BUSY_MESSAGE, BACKUP_CLI_TIMEOUT_MS, BackupRunService } from '../src/setup/BackupRunService';
import { dropKeepName, dropOldPreUpdate, isPreUpdate, parseKeep, pruneSafely, skipsPruning } from '../src/setup/backupRetention';

/**
 * One backup from the command line (the scheduled backups run this inside the backend container).
 * Prints the archive's file name as the last line of stdout, then removes the archives beyond BACKUP_KEEP (not with --no-prune).
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dir = process.env.BACKUP_DIR || '/app/backups/install';
  // After a successful update: no backup, only the earlier pre-update copies go
  const keepName = dropKeepName(args);
  if (keepName) {
    for (const name of dropOldPreUpdate(dir, keepName)) console.error(`Copie veche ștearsă: ${name}`);
    return;
  }
  // The copy before an update: own name (retention never matches it) and no pruning in its own run
  const preUpdate = isPreUpdate(args);
  const result = await new BackupRunService({ timeoutMs: BACKUP_CLI_TIMEOUT_MS, namePrefix: preUpdate ? 'chapp-preupdate' : undefined }).run();
  const removed = preUpdate || skipsPruning(args)
    ? []
    : pruneSafely(dir, parseKeep(process.env.BACKUP_KEEP), result.file);
  for (const name of removed) console.error(`Copie veche ștearsă: ${name}`);
  // For a person reading the scheduler's log: the full place. The last line of stdout stays the bare file name (backup.sh reads it)
  console.error(`Copia a fost salvată în ${join(dir, result.file)}`);
  console.log(result.file);
}

main()
  .catch(error => {
    console.error('Copia de siguranță a eșuat:', (error as Error).message);
    // Another run holds the lock: its own code, so the caller can tell it from a real failure
    process.exitCode = (error as Error).message === BACKUP_BUSY_MESSAGE ? BACKUP_BUSY_EXIT_CODE : 1;
  })
  .finally(() => pool.end());
