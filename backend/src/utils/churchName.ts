/** What documents and messages call the church when no name is set yet */
export const FALLBACK_CHURCH_NAME = 'Biserica';

/** The church's name, or «Biserica» while none is set. The one place this fallback lives. */
export function displayChurchName(name: string | null | undefined): string {
  const trimmed = (name ?? '').trim();
  return trimmed || FALLBACK_CHURCH_NAME;
}
