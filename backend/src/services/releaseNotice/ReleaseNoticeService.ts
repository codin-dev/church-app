import type { ReleaseNoticeKind, ReleaseNoticeRepository } from '../../repositories/ReleaseNoticeRepository';
import { ChangelogSection } from './changelog';
import { FeedRelease } from './feed';
import { compareVersions, isReleaseVersion } from './versions';

/** The feed keeps at most this many releases (see parseFeed). */
const FEED_LIMIT = 30;

export type ReleaseNotice = {
  current: string;
  updateAvailable: { latest: string; missing: FeedRelease[]; olderVersionsOmitted: boolean } | null;
  whatsNew: { from: string | null; versions: ChangelogSection[] } | null;
};

type Deps = {
  current: string;
  feed: () => FeedRelease[];
  changelog: () => ChangelogSection[];
  repo: Pick<ReleaseNoticeRepository, 'lastUpgrade' | 'seen' | 'markSeen'>;
};

/** Feed releases newer than `current`, newest first, one entry per version. */
export function missingReleases(feed: FeedRelease[], current: string): FeedRelease[] {
  const byVersion = new Map<string, FeedRelease>();
  for (const release of feed) {
    if (compareVersions(release.version, current) > 0 && !byVersion.has(release.version)) {
      byVersion.set(release.version, release);
    }
  }
  return [...byVersion.values()].sort((a, b) => compareVersions(b.version, a.version));
}

/** Newest feed version strictly newer than `current`, or null. */
export function latestVersion(feed: FeedRelease[], current: string): string | null {
  if (!isReleaseVersion(current)) return null;
  return missingReleases(feed, current)[0]?.version ?? null;
}

export class ReleaseNoticeService {
  constructor(private readonly deps: Deps) {}

  async forUser(userId: number): Promise<ReleaseNotice> {
    const { current } = this.deps;
    if (!isReleaseVersion(current)) return { current, updateAvailable: null, whatsNew: null };

    const seen = await this.deps.repo.seen(userId);
    return {
      current,
      updateAvailable: this.updateAvailable(seen.updateAvailable),
      whatsNew: await this.whatsNew(seen.whatsNew),
    };
  }

  /**
   * What a check asked for from the settings page shows: the versions newer than the installed one, even when this
   * person already closed that notice. Never the "what's new" part, which belongs to the automatic notice.
   */
  updateCheck(): ReleaseNotice {
    const { current } = this.deps;
    return { current, updateAvailable: isReleaseVersion(current) ? this.updateAvailable(null) : null, whatsNew: null };
  }

  /** Records a notice as seen only when `version` is the newest one it shows to this user right now. */
  async markSeen(userId: number, kind: ReleaseNoticeKind, version: string): Promise<boolean> {
    const notice = await this.forUser(userId);
    const shown = kind === 'update_available'
      ? notice.updateAvailable?.latest ?? null
      : notice.whatsNew ? notice.current : null;
    if (shown === null || shown !== version) return false;
    await this.deps.repo.markSeen(userId, kind, version);
    return true;
  }

  private updateAvailable(seenVersion: string | null): ReleaseNotice['updateAvailable'] {
    const { current } = this.deps;
    const feed = this.deps.feed();
    const missing = missingReleases(feed, current);
    if (missing.length === 0 || seenVersion === missing[0].version) return null;

    const oldestInFeed = feed.reduce<string | null>(
      (oldest, r) => (oldest === null || compareVersions(r.version, oldest) < 0 ? r.version : oldest),
      null
    );
    const olderVersionsOmitted = feed.length >= FEED_LIMIT
      && oldestInFeed !== null && compareVersions(oldestInFeed, current) > 0;
    return { latest: missing[0].version, missing, olderVersionsOmitted };
  }

  private async whatsNew(seenVersion: string | null): Promise<ReleaseNotice['whatsNew']> {
    const { current } = this.deps;
    // Nothing is new when the user already saw this version or a newer one, or after a rollback
    if (seenVersion !== null && isReleaseVersion(seenVersion) && compareVersions(seenVersion, current) >= 0) return null;

    const { from: upgradedFrom, rolledBack } = await this.deps.repo.lastUpgrade(current);
    if (rolledBack) return null;
    const below = (v: string | null): v is string =>
      v !== null && isReleaseVersion(v) && compareVersions(v, current) < 0;
    const bounds = [seenVersion, upgradedFrom].filter(below);
    const lower = bounds.sort(compareVersions).pop() ?? null;

    const versions = this.deps.changelog().filter((s) =>
      lower === null
        ? s.version === current
        : compareVersions(s.version, lower) > 0 && compareVersions(s.version, current) <= 0
    );
    return versions.length === 0 ? null : { from: lower, versions };
  }
}
