import { describe, expect, it, vi } from 'vitest';
import { ReleaseNoticeService } from '../ReleaseNoticeService';
import { FeedRelease } from '../feed';
import { ChangelogSection } from '../changelog';

const release = (version: string): FeedRelease => ({ version, publishedAt: '2026-12-01', notes: `- ${version}` });
const section = (version: string): ChangelogSection => ({ version, notes: `- ${version}` });

type Seen = { updateAvailable: string | null; whatsNew: string | null };

function build(opts: {
  current?: string;
  feed?: string[];
  changelog?: string[];
  from?: string | null;
  rolledBack?: boolean;
  seen?: Partial<Seen>;
}) {
  const feed = { list: (opts.feed ?? []).map(release) };
  const repo = {
    lastUpgrade: vi.fn(async () => ({ from: opts.from ?? null, rolledBack: opts.rolledBack ?? false })),
    seen: vi.fn(async (): Promise<Seen> => ({ updateAvailable: null, whatsNew: null, ...opts.seen })),
    markSeen: vi.fn(async () => {}),
  };
  const service = new ReleaseNoticeService({
    current: opts.current ?? '1.2.0',
    feed: () => feed.list,
    changelog: () => (opts.changelog ?? []).map(section),
    repo,
  });
  return { service, repo, feed };
}

describe('ReleaseNoticeService.forUser: update available', () => {
  it('lists every newer feed version, newest first', async () => {
    const { service } = build({ feed: ['1.5.0', '1.4.1', '1.3.0', '1.2.0', '1.1.0'] });
    const notice = await service.forUser(1);
    expect(notice.current).toBe('1.2.0');
    expect(notice.updateAvailable?.latest).toBe('1.5.0');
    expect(notice.updateAvailable?.missing.map((r) => r.version)).toEqual(['1.5.0', '1.4.1', '1.3.0']);
    expect(notice.updateAvailable?.olderVersionsOmitted).toBe(false);
  });

  it('is null when nothing is newer', async () => {
    const { service } = build({ feed: ['1.2.0', '1.1.0'] });
    expect((await service.forUser(1)).updateAvailable).toBeNull();
  });

  it('is null once the newest version was seen, and comes back when the feed gains a newer one', async () => {
    const { service, feed } = build({ feed: ['1.5.0', '1.4.1', '1.3.0'], seen: { updateAvailable: '1.5.0' } });
    expect((await service.forUser(1)).updateAvailable).toBeNull();

    feed.list = ['1.6.0', '1.5.0', '1.4.1', '1.3.0'].map(release);
    const notice = await service.forUser(1);
    expect(notice.updateAvailable?.missing.map((r) => r.version)).toEqual(['1.6.0', '1.5.0', '1.4.1', '1.3.0']);
  });

  it('keeps the first entry when the feed repeats a version', async () => {
    const { service, feed } = build({});
    feed.list = [release('1.3.0'), { ...release('1.3.0'), notes: 'duplicate' }];
    const missing = (await service.forUser(1)).updateAvailable?.missing;
    expect(missing).toEqual([release('1.3.0')]);
  });

  it('flags omitted older versions when a full feed is entirely newer than the install', async () => {
    const versions = Array.from({ length: 30 }, (_, i) => `2.${29 - i}.0`);
    const { service } = build({ feed: versions });
    expect((await service.forUser(1)).updateAvailable?.olderVersionsOmitted).toBe(true);
  });

  it('does not flag omitted versions when the full feed reaches the install', async () => {
    const versions = [...Array.from({ length: 29 }, (_, i) => `2.${28 - i}.0`), '1.2.0'];
    const { service } = build({ feed: versions });
    expect((await service.forUser(1)).updateAvailable?.olderVersionsOmitted).toBe(false);
  });
});

describe('ReleaseNoticeService.forUser: what is new', () => {
  const changelog = ['1.5.0', '1.4.1', '1.3.0', '1.2.0'];

  it('lists the versions since the upgrade', async () => {
    const { service } = build({ current: '1.5.0', changelog, from: '1.2.0' });
    const { whatsNew } = await service.forUser(1);
    expect(whatsNew?.from).toBe('1.2.0');
    expect(whatsNew?.versions.map((s) => s.version)).toEqual(['1.5.0', '1.4.1', '1.3.0']);
  });

  it('shows only the current version when there is no upgrade row', async () => {
    const { service } = build({ current: '1.5.0', changelog });
    const { whatsNew } = await service.forUser(1);
    expect(whatsNew?.from).toBeNull();
    expect(whatsNew?.versions.map((s) => s.version)).toEqual(['1.5.0']);
  });

  it('starts after the version the user already saw when that is newer than the upgrade origin', async () => {
    const { service } = build({ current: '1.5.0', changelog, from: '1.2.0', seen: { whatsNew: '1.3.0' } });
    const { whatsNew } = await service.forUser(1);
    expect(whatsNew?.from).toBe('1.3.0');
    expect(whatsNew?.versions.map((s) => s.version)).toEqual(['1.5.0', '1.4.1']);
  });

  it('is null once the current version was seen', async () => {
    const { service } = build({ current: '1.5.0', changelog, from: '1.2.0', seen: { whatsNew: '1.5.0' } });
    expect((await service.forUser(1)).whatsNew).toBeNull();
  });

  it('is null after a rollback when the user saw the newer version', async () => {
    const { service } = build({ current: '1.4.1', changelog, rolledBack: true, seen: { whatsNew: '1.5.0' } });
    expect((await service.forUser(1)).whatsNew).toBeNull();
  });

  it('is null after a rollback when the user saw nothing', async () => {
    const { service } = build({ current: '1.4.1', changelog, rolledBack: true });
    expect((await service.forUser(1)).whatsNew).toBeNull();
  });

  it('is null when the user already saw a newer version', async () => {
    const { service } = build({ current: '1.4.1', changelog, seen: { whatsNew: '1.5.0' } });
    expect((await service.forUser(1)).whatsNew).toBeNull();
  });

  it('is null when the changelog has nothing for the current version', async () => {
    const { service } = build({ current: '1.6.0', changelog });
    expect((await service.forUser(1)).whatsNew).toBeNull();
  });
});

describe('ReleaseNoticeService for a non-release build', () => {
  it('shows nothing', async () => {
    const { service } = build({ current: 'dev', feed: ['1.5.0'], changelog: ['1.5.0'] });
    expect(await service.forUser(1)).toEqual({ current: 'dev', updateAvailable: null, whatsNew: null });
  });
});

describe('ReleaseNoticeService.markSeen', () => {
  it('refuses a version that is not the newest one shown', async () => {
    const { service, repo } = build({ feed: ['1.5.0', '1.4.1'] });
    expect(await service.markSeen(1, 'update_available', '1.4.1')).toBe(false);
    expect(repo.markSeen).not.toHaveBeenCalled();
  });

  it('records the newest available version', async () => {
    const { service, repo } = build({ feed: ['1.5.0', '1.4.1'] });
    expect(await service.markSeen(7, 'update_available', '1.5.0')).toBe(true);
    expect(repo.markSeen).toHaveBeenCalledWith(7, 'update_available', '1.5.0');
  });

  it('records the current version for what is new', async () => {
    const { service, repo } = build({ current: '1.5.0', changelog: ['1.5.0'] });
    expect(await service.markSeen(7, 'whats_new', '1.5.0')).toBe(true);
    expect(repo.markSeen).toHaveBeenCalledWith(7, 'whats_new', '1.5.0');
  });

  it('refuses when the notice would not be shown', async () => {
    const { service, repo } = build({ current: '1.5.0', changelog: ['1.5.0'], seen: { whatsNew: '1.5.0' } });
    expect(await service.markSeen(7, 'whats_new', '1.5.0')).toBe(false);
    expect(await service.markSeen(7, 'update_available', '1.5.0')).toBe(false);
    expect(repo.markSeen).not.toHaveBeenCalled();
  });
});

describe('ReleaseNoticeService.updateCheck', () => {
  it('lists the newer versions even after this person closed that notice', () => {
    const { service, repo } = build({ feed: ['1.3.0', '1.2.0'], seen: { updateAvailable: '1.3.0' } });
    const notice = service.updateCheck();
    expect(notice.updateAvailable?.latest).toBe('1.3.0');
    expect(notice.whatsNew).toBeNull();
    expect(repo.seen).not.toHaveBeenCalled();
  });

  it('has nothing available when the install is the newest', () => {
    const { service } = build({ feed: ['1.2.0'] });
    expect(service.updateCheck()).toEqual({ current: '1.2.0', updateAvailable: null, whatsNew: null });
  });

  it('has nothing available for a non-release build', () => {
    const { service } = build({ current: 'dev', feed: ['1.3.0'] });
    expect(service.updateCheck().updateAvailable).toBeNull();
  });
});
