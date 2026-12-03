import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHECK_MIN_INTERVAL_MS, UpdateFeedService, feedUrl } from '../UpdateFeedService';

const URL_OK = 'https://feed.example.com/church-app-latest.json';
const body = (versions: string[]) =>
  JSON.stringify({
    schemaVersion: 1,
    releases: versions.map((version) => ({ version, publishedAt: '2026-12-01', notes: '- a' })),
  });
const reply = (text: string, status = 200) => new Response(text, { status });

describe('UpdateFeedService', () => {
  afterEach(() => vi.useRealTimers());

  it('keeps the last good result when a later fetch fails', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply(body(['0.3.0'])))
      .mockResolvedValueOnce(reply('boom', 500))
      .mockResolvedValueOnce(reply('not json'));
    const warn = vi.fn();
    const service = new UpdateFeedService({ url: URL_OK, fetch: fetchMock as unknown as typeof fetch, logger: { warn } });

    expect(service.releases()).toEqual([]);
    await service.refresh();
    expect(service.releases().map((r) => r.version)).toEqual(['0.3.0']);

    await service.refresh();
    expect(service.releases().map((r) => r.version)).toEqual(['0.3.0']);
    expect(warn).toHaveBeenCalledTimes(1);

    await service.refresh();
    expect(service.releases().map((r) => r.version)).toEqual(['0.3.0']);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('sends only the User-Agent header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(body(['0.3.0'])));
    const service = new UpdateFeedService({ url: URL_OK, fetch: fetchMock as unknown as typeof fetch });
    await service.refresh();
    expect(fetchMock.mock.calls[0][0]).toBe(URL_OK);
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ 'User-Agent': 'church-app-update-check' });
  });

  it('aborts a fetch that never resolves after 10 seconds without throwing', async () => {
    vi.useFakeTimers();
    const warn = vi.fn();
    let requested = 0;
    const hanging = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal!.addEventListener('abort', () => reject(new Error('aborted')));
      })) as unknown as typeof fetch;
    const timeoutSignal = (ms: number) => {
      requested = ms;
      const controller = new AbortController();
      setTimeout(() => controller.abort(), ms);
      return controller.signal;
    };
    const service = new UpdateFeedService({ url: URL_OK, fetch: hanging, logger: { warn }, timeoutSignal });

    const pending = service.refresh();
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(pending).resolves.toBe(false);
    expect(requested).toBe(10_000);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(service.releases()).toEqual([]);
  });

  it('rejects an oversized body', async () => {
    const warn = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue(reply('x'.repeat(200_001)));
    const service = new UpdateFeedService({ url: URL_OK, fetch: fetchMock as unknown as typeof fetch, logger: { warn } });
    await service.refresh();
    expect(service.releases()).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('makes no request without a url', async () => {
    const fetchMock = vi.fn();
    const service = new UpdateFeedService({ url: null, fetch: fetchMock as unknown as typeof fetch });
    await service.refresh();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(service.releases()).toEqual([]);
  });
});

describe('feedUrl', () => {
  it('accepts only https urls', () => {
    expect(feedUrl({ UPDATE_FEED_URL: ` ${URL_OK} ` })).toBe(URL_OK);
    expect(feedUrl({ UPDATE_FEED_URL: 'http://x' })).toBeNull();
    expect(feedUrl({ UPDATE_FEED_URL: '' })).toBeNull();
    expect(feedUrl({})).toBeNull();
  });
});

describe('UpdateFeedService.checkNow', () => {
  const make = (fetchMock: ReturnType<typeof vi.fn>, clock: { t: number }, url: string | null = URL_OK) =>
    new UpdateFeedService({ url, fetch: fetchMock as unknown as typeof fetch, logger: { warn: vi.fn() }, now: () => clock.t });

  it('reads the feed and says whether it worked', async () => {
    const clock = { t: 0 };
    const ok = make(vi.fn().mockResolvedValue(reply(body(['0.3.0']))), clock);
    expect(await ok.checkNow()).toBe(true);
    expect(ok.releases().map((r) => r.version)).toEqual(['0.3.0']);
    const failing = make(vi.fn().mockResolvedValue(reply('boom', 500)), clock);
    expect(await failing.checkNow()).toBe(false);
  });

  it('reads the feed at most once a minute and repeats the last result', async () => {
    const clock = { t: 1_000 };
    const fetchMock = vi.fn().mockResolvedValue(reply(body(['0.3.0'])));
    const service = make(fetchMock, clock);
    expect(await service.checkNow()).toBe(true);
    clock.t += CHECK_MIN_INTERVAL_MS - 1;
    fetchMock.mockResolvedValue(reply('boom', 500));
    expect(await service.checkNow()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    clock.t += 1;
    expect(await service.checkNow()).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('counts the scheduled refresh as the last read', async () => {
    const clock = { t: 0 };
    const fetchMock = vi.fn().mockResolvedValue(reply(body(['0.3.0'])));
    const service = make(fetchMock, clock);
    await service.refresh();
    expect(await service.checkNow()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('joins a read already under way', async () => {
    const clock = { t: 0 };
    let release: (r: Response) => void = () => {};
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => { release = resolve; }));
    const service = make(fetchMock, clock);
    const first = service.checkNow();
    const second = service.checkNow();
    release(reply(body(['0.3.0'])));
    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never reads anything when no feed is configured', async () => {
    const fetchMock = vi.fn();
    const service = make(fetchMock, { t: 0 }, null);
    expect(service.configured()).toBe(false);
    expect(await service.checkNow()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
