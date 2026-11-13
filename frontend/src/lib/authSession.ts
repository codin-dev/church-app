import { API_BASE } from './apiBase';
/**
 * The one place that renews the session. The refresh token rotates and the backend treats a
 * reused one as a breach (it revokes every session of the user), so every refresh in the app —
 * AuthContext, the dashboard client and the public member reads — must go through `refreshOnce`.
 */

/** Emitted on `window` when the stored tokens are cleared in this tab. */
export const AUTH_LOGOUT_EVENT = 'auth:logout';

export type RefreshResult =
  | { status: 'refreshed'; accessToken: string }
  /** The server refused the refresh token (401/403), or there is none: the tokens are cleared. */
  | { status: 'rejected' }
  /** Network error, 5xx or an unexpected reply: the tokens are kept, try again later. */
  | { status: 'unavailable' };

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function readStoredAccessToken(): string | null {
  return read('accessToken');
}

/** Stores the tokens of a new session, exactly as a login does. */
export function storeSessionTokens(accessToken: string, refreshToken: string): void {
  localStorage.setItem('accessToken', accessToken);
  localStorage.setItem('refreshToken', refreshToken);
}

/**
 * Signing out: the server ends this session (its refresh token stops working), then the tokens are forgotten
 * here. The server call is best effort, so signing out works offline too.
 */
export async function endSession(): Promise<void> {
  const refreshToken = read('refreshToken');
  if (refreshToken) {
    await fetch(`${API_BASE}/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    }).catch(() => undefined);
  }
  clearStoredTokens();
}

/** Removes the stored session tokens (what logout does), without navigating anywhere. */
export function clearStoredTokens(): void {
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
  // Clean up legacy token key if it exists
  localStorage.removeItem('token');
  window.dispatchEvent(new Event(AUTH_LOGOUT_EVENT));
}

async function postRefresh(refreshToken: string): Promise<RefreshResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
  } catch (error) {
    console.error('Token refresh failed:', error);
    return { status: 'unavailable' };
  }

  if (response.status === 401 || response.status === 403) {
    // Another tab may have rotated the token while this request was in flight: its tokens win.
    if (read('refreshToken') !== refreshToken) {
      const current = readStoredAccessToken();
      if (current) return { status: 'refreshed', accessToken: current };
    }
    clearStoredTokens();
    return { status: 'rejected' };
  }
  if (!response.ok) return { status: 'unavailable' };

  try {
    const data = await response.json();
    if (data.success && data.data?.accessToken) {
      localStorage.setItem('accessToken', data.data.accessToken);
      // ROLLING REFRESH TOKEN: Save new refresh token if returned
      if (data.data.refreshToken) localStorage.setItem('refreshToken', data.data.refreshToken);
      return { status: 'refreshed', accessToken: data.data.accessToken };
    }
  } catch (error) {
    console.error('Token refresh reply could not be read:', error);
  }
  return { status: 'unavailable' };
}

async function runRefresh(seenRefreshToken: string | null): Promise<RefreshResult> {
  const refreshToken = read('refreshToken');
  if (!refreshToken) {
    clearStoredTokens();
    return { status: 'rejected' };
  }
  // While this tab waited for the cross-tab lock, another tab rotated the tokens: use them.
  const accessToken = readStoredAccessToken();
  if (refreshToken !== seenRefreshToken && accessToken) return { status: 'refreshed', accessToken };
  return postRefresh(refreshToken);
}

/** Serializes refreshes across tabs with the Web Locks API when the browser has it. */
function withCrossTabLock(run: () => Promise<RefreshResult>): Promise<RefreshResult> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks) return run();
  // The lock's promise resolves with the callback's result (lib.dom types it as a nested promise).
  return locks.request('chapp-auth-refresh', run) as unknown as Promise<RefreshResult>;
}

let pending: Promise<RefreshResult> | null = null;

/** Renews the access token. Concurrent callers in this tab share one request. */
export function refreshOnce(): Promise<RefreshResult> {
  if (typeof window === 'undefined') return Promise.resolve({ status: 'unavailable' });
  if (!pending) {
    const seenRefreshToken = read('refreshToken');
    pending = withCrossTabLock(() => runRefresh(seenRefreshToken)).finally(() => {
      pending = null;
    });
  }
  return pending;
}

/**
 * After a 401 for a request sent with `usedToken`: when the stored access token already differs
 * (another caller or tab renewed it meanwhile) it is returned as is; otherwise the session is renewed.
 */
export function renewAfter401(usedToken: string | null): Promise<RefreshResult> {
  const current = readStoredAccessToken();
  if (current && current !== usedToken) return Promise.resolve({ status: 'refreshed', accessToken: current });
  return refreshOnce();
}
