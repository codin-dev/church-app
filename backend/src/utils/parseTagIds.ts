/** The largest id a PostgreSQL integer column holds; a larger one makes the query fail. */
export const MAX_DB_ID = 2147483647;

/**
 * The `tags` filter of the members list and export: "1,2" → [1, 2]. Anything that is not a positive
 * whole number a tag id could be is dropped; nothing usable (or no parameter) means no filter.
 */
export function parseTagIds(raw: unknown): number[] | undefined {
  if (typeof raw !== 'string') return undefined;
  const ids = raw.split(',').map(part => part.trim())
    .filter(part => /^[1-9]\d{0,9}$/.test(part)).map(Number).filter(id => id <= MAX_DB_ID);
  const unique = [...new Set(ids)];
  return unique.length > 0 ? unique : undefined;
}
