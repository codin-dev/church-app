export const SONGS_HUB_SETTINGS_PATH = '/dashboard/settings/songs-hub';

export interface SongsHubLinkReply {
  status: number;
  body: { success?: boolean; data?: { connected?: boolean; url?: string; canConnect?: boolean } };
}

export interface SongsHubMenuTarget {
  href: string;
  /** An external address: a plain same-tab link, not a Next.js client navigation */
  external: boolean;
}

/** Turns the answer of GET /songs-hub/link into where the "Cântări" menu item points; null hides the item. */
export function songsHubMenuTarget(reply: SongsHubLinkReply | null): SongsHubMenuTarget | null {
  if (!reply || reply.status < 200 || reply.status >= 300) return null;
  const data = reply.body?.data;
  if (!data) return null;
  if (data.connected) return data.url ? { href: data.url, external: true } : null;
  return data.canConnect ? { href: SONGS_HUB_SETTINGS_PATH, external: false } : null;
}
