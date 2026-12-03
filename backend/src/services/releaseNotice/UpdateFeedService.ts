import { Logger } from '../../utils/logger';
import { FeedRelease, parseFeed } from './feed';

const FETCH_TIMEOUT_MS = 10_000;
const MAX_BODY_CHARS = 200_000;
/** A check asked for from the app reads the feed at most once a minute; quicker asks get the last result */
export const CHECK_MIN_INTERVAL_MS = 60_000;

/** The configured update feed address; only https:// is accepted */
export function feedUrl(env: Record<string, string | undefined> = process.env): string | null {
  const value = (env.UPDATE_FEED_URL ?? '').trim();
  return value.startsWith('https://') ? value : null;
}

type Deps = {
  url: string | null;
  fetch?: typeof fetch;
  logger?: Pick<Logger, 'warn'>;
  /** Builds the abort signal for one request; injectable so tests do not depend on real timers */
  timeoutSignal?: (ms: number) => AbortSignal;
  now?: () => number;
};

/** Keeps the last good copy of the published release list; a failed refresh never loses it and never throws */
export class UpdateFeedService {
  private current: FeedRelease[] = [];
  private readonly url: string | null;
  private readonly fetchImpl: typeof fetch;
  private readonly logger: Pick<Logger, 'warn'>;
  private readonly timeoutSignal: (ms: number) => AbortSignal;
  private readonly now: () => number;
  private lastCheck: { at: number; ok: boolean } | null = null;
  private inFlight: Promise<boolean> | null = null;

  constructor(deps: Deps) {
    this.url = deps.url;
    this.fetchImpl = deps.fetch ?? fetch;
    this.logger = deps.logger ?? new Logger('UpdateFeed');
    this.timeoutSignal = deps.timeoutSignal ?? ((ms) => AbortSignal.timeout(ms));
    this.now = deps.now ?? Date.now;
  }

  /** False when UPDATE_FEED_URL is empty or not https://: the server never checks for new versions */
  configured(): boolean {
    return this.url !== null;
  }

  releases(): FeedRelease[] {
    return this.current;
  }

  /** Reads the feed now; true when it was read and is valid */
  async refresh(): Promise<boolean> {
    if (!this.url) return false;
    const ok = await this.fetchFeed(this.url);
    this.lastCheck = { at: this.now(), ok };
    return ok;
  }

  /**
   * A check asked for by a person: reads the feed unless it was read less than a minute ago (then answers with
   * that result), and joins a read already under way, so repeated clicks never reach GitHub more than once a minute.
   */
  checkNow(): Promise<boolean> {
    if (!this.url) return Promise.resolve(false);
    if (this.inFlight) return this.inFlight;
    if (this.lastCheck && this.now() - this.lastCheck.at < CHECK_MIN_INTERVAL_MS) return Promise.resolve(this.lastCheck.ok);
    this.inFlight = this.refresh().finally(() => { this.inFlight = null; });
    return this.inFlight;
  }

  private async fetchFeed(url: string): Promise<boolean> {
    try {
      const response = await this.fetchImpl(url, {
        headers: { 'User-Agent': 'church-app-update-check' },
        signal: this.timeoutSignal(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      if (text.length > MAX_BODY_CHARS) throw new Error('feed is too large');
      const parsed = parseFeed(text);
      if (!parsed) throw new Error('feed is not valid');
      this.current = parsed;
      return true;
    } catch (error) {
      this.logger.warn(`Update feed could not be refreshed (${(error as Error).message})`);
      return false;
    }
  }
}

export const updateFeed = new UpdateFeedService({ url: feedUrl() });

/** First fetch a minute after startup, then every 12 hours; never keeps the process alive or stops it */
export function startUpdateFeed(): void {
  if (!feedUrl()) return;
  const refresh = () => { void updateFeed.refresh(); };
  setTimeout(refresh, 60_000).unref();
  setInterval(refresh, 12 * 60 * 60 * 1000).unref();
}
