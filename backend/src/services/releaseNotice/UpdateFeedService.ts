import { Logger } from '../../utils/logger';
import { FeedRelease, parseFeed } from './feed';

const FETCH_TIMEOUT_MS = 10_000;
const MAX_BODY_CHARS = 200_000;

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
};

/** Keeps the last good copy of the published release list; a failed refresh never loses it and never throws */
export class UpdateFeedService {
  private current: FeedRelease[] = [];
  private readonly url: string | null;
  private readonly fetchImpl: typeof fetch;
  private readonly logger: Pick<Logger, 'warn'>;
  private readonly timeoutSignal: (ms: number) => AbortSignal;

  constructor(deps: Deps) {
    this.url = deps.url;
    this.fetchImpl = deps.fetch ?? fetch;
    this.logger = deps.logger ?? new Logger('UpdateFeed');
    this.timeoutSignal = deps.timeoutSignal ?? ((ms) => AbortSignal.timeout(ms));
  }

  releases(): FeedRelease[] {
    return this.current;
  }

  async refresh(): Promise<void> {
    if (!this.url) return;
    try {
      const response = await this.fetchImpl(this.url, {
        headers: { 'User-Agent': 'church-app-update-check' },
        signal: this.timeoutSignal(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      if (text.length > MAX_BODY_CHARS) throw new Error('feed is too large');
      const parsed = parseFeed(text);
      if (!parsed) throw new Error('feed is not valid');
      this.current = parsed;
    } catch (error) {
      this.logger.warn(`Update feed could not be refreshed (${(error as Error).message})`);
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
