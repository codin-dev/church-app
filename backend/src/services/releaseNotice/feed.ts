import { compareVersions, isReleaseVersion } from './versions';

export type FeedRelease = { version: string; publishedAt: string; notes: string };

const MAX_BODY_BYTES = 200_000;
const MAX_NOTES_CHARS = 20_000;
const MAX_RELEASES = 30;

function toRelease(raw: unknown): FeedRelease | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { version, publishedAt, notes } = raw as Record<string, unknown>;
  if (typeof version !== 'string' || !isReleaseVersion(version)) return null;
  if (typeof publishedAt !== 'string' || Number.isNaN(Date.parse(publishedAt))) return null;
  if (typeof notes !== 'string' || notes.length > MAX_NOTES_CHARS) return null;
  return { version, publishedAt, notes };
}

/** Returns null when the whole document is invalid; otherwise the valid entries, newest first. */
export function parseFeed(body: string): FeedRelease[] | null {
  if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) return null;
  let doc: unknown;
  try {
    doc = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof doc !== 'object' || doc === null) return null;
  const { schemaVersion, releases } = doc as Record<string, unknown>;
  if (schemaVersion !== 1 || !Array.isArray(releases)) return null;

  return releases
    .map(toRelease)
    .filter((r): r is FeedRelease => r !== null)
    .sort((a, b) => compareVersions(b.version, a.version))
    .slice(0, MAX_RELEASES);
}
