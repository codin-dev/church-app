/**
 * Protecții pentru comanda de resetare a bazei locale.
 * Resetarea șterge schema `public`, deci refuză orice bază care nu e sigur locală.
 */

export interface DatabaseState {
  /** Există tabelul-marker `local_dev_marker` (creat de seed). */
  hasMarker: boolean;
  /** `users` sau `members` există și conține rânduri. */
  hasUserData: boolean;
}

/** Subset minim din `pg` necesar pentru inspecție (permite teste fără bază). */
export interface Queryable {
  query(text: string): Promise<{ rows: Record<string, unknown>[] }>;
}

export function assertResetAllowed(env: NodeJS.ProcessEnv, db: DatabaseState): void {
  if (env.NODE_ENV !== 'development') {
    throw new Error('NODE_ENV trebuie să fie development.');
  }
  if (env.ALLOW_DB_RESET !== 'local') {
    throw new Error('Lipsește ALLOW_DB_RESET=local.');
  }
  if (!db.hasMarker && db.hasUserData) {
    throw new Error(
      'Baza are date și nu a fost creată de seed (lipsește local_dev_marker). Refuz să o șterg.'
    );
  }
}

const DATA_TABLES = ['users', 'members'] as const;

export async function inspectDatabase(client: Queryable): Promise<DatabaseState> {
  const marker = await client.query(
    `SELECT to_regclass('public.local_dev_marker') IS NOT NULL AS present`
  );
  const hasMarker = marker.rows[0]?.present === true;

  let hasUserData = false;
  for (const table of DATA_TABLES) {
    const exists = await client.query(
      `SELECT to_regclass('public.${table}') IS NOT NULL AS present`
    );
    if (exists.rows[0]?.present !== true) continue;
    const rows = await client.query(`SELECT EXISTS (SELECT 1 FROM public.${table}) AS has_rows`);
    if (rows.rows[0]?.has_rows === true) hasUserData = true;
  }

  return { hasMarker, hasUserData };
}
