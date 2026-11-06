import { opendir } from 'fs/promises';
import { join } from 'path';
import type { SetupService } from './SetupService';
import type { Logger } from '../utils/logger';

export const UPLOADS_OVER_EMPTY_DATABASE_MESSAGE =
  'Atenție: baza de date este goală (asistentul de configurare nu are încă un administrator), dar folderul uploads conține deja fișiere. ' +
  'Pare o instanță existentă pusă peste o bază de date goală (de exemplu volumul bazei de date s-a pierdut sau a fost înlocuit, ori fișierele încărcate sunt într-un folder al serverului, nu într-un volum). ' +
  'Nu treceți prin asistent: verificați întâi volumul bazei de date sau restaurați o copie de siguranță.';

/** True at the first file found anywhere below `dir`; the empty folders the app makes itself do not count */
async function holdsAFile(dir: string): Promise<boolean> {
  const entries = await opendir(dir);
  for await (const entry of entries) {
    if (entry.isFile() || entry.isSymbolicLink()) return true;
    if (entry.isDirectory() && (await holdsAFile(join(dir, entry.name)))) return true;
  }
  return false;
}

/**
 * At startup: the wizard still needs its first admin, yet the uploads already hold files. That is what an existing
 * install looks like when its database volume was lost or replaced. Only a warning; it never stops the start.
 * Returns true when it warned.
 */
export async function warnIfUploadsOverEmptyDatabase(
  setup: Pick<SetupService, 'status'>,
  uploadsDir: string,
  logger: Pick<Logger, 'warn'>
): Promise<boolean> {
  try {
    const { required, adminExists } = await setup.status();
    if (!required || adminExists) return false;
    if (!(await holdsAFile(uploadsDir))) return false;
  } catch {
    return false;
  }
  logger.warn(UPLOADS_OVER_EMPTY_DATABASE_MESSAGE, { uploadsDir });
  return true;
}
