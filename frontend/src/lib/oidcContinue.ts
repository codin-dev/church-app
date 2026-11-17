export const CONNECT_FAILED = 'Conectarea la biblioteca de cântări nu a reușit. Încearcă din nou.';

export interface OidcPostReply {
  status: number;
  body: { redirectTo?: string; error?: string };
}

export interface ContinueDeps {
  hasToken(): boolean;
  post(path: string): Promise<OidcPostReply>;
  /** Origin of the backend API (the provider lives under it); redirects anywhere else are refused */
  apiOrigin: string;
}

/** The origin the API answers on: API_BASE is either absolute or a path on the page's own origin */
export function apiOriginFor(apiBase: string, pageOrigin: string): string {
  try {
    return new URL(apiBase, pageOrigin).origin;
  } catch {
    return pageOrigin;
  }
}

/**
 * The provider always sends the browser back to itself (its resume step), so only an http(s) URL on the API origin
 * is followed; anything else (another site, javascript:, a malformed value) is refused.
 */
export function isProviderUrl(url: string, apiOrigin: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.origin === apiOrigin;
}

export type ContinueResult =
  | { kind: 'redirect'; url: string }
  | { kind: 'login'; url: string }
  /** `cancellable` is false when the request is already gone (expired or finished): there is nothing to cancel */
  | { kind: 'error'; message: string; cancellable: boolean };

export const confirmPath = (uid: string) => `/oidc/interaction/${encodeURIComponent(uid)}/confirm`;
export const abortPath = (uid: string) => `/oidc/interaction/${encodeURIComponent(uid)}/abort`;

function loginUrl(uid: string): string {
  return `/login?redirectUrl=${encodeURIComponent(`/oidc/continue/${encodeURIComponent(uid)}`)}`;
}

/**
 * Confirms the pending hub login with the church-app session. A person who is not signed in goes to the login page
 * and comes back here afterwards.
 */
export async function continueOidc(uid: string, deps: ContinueDeps): Promise<ContinueResult> {
  if (!deps.hasToken()) return { kind: 'login', url: loginUrl(uid) };
  const failed: ContinueResult = { kind: 'error', message: CONNECT_FAILED, cancellable: true };
  let reply: OidcPostReply;
  try {
    reply = await deps.post(confirmPath(uid));
  } catch {
    return failed;
  }
  if (reply.status === 401) return { kind: 'login', url: loginUrl(uid) };
  if (reply.status === 200 && reply.body.redirectTo) {
    if (isProviderUrl(reply.body.redirectTo, deps.apiOrigin)) return { kind: 'redirect', url: reply.body.redirectTo };
    return failed;
  }
  if (reply.status === 410) return { kind: 'error', message: reply.body.error || CONNECT_FAILED, cancellable: false };
  return failed;
}

/** Tells the provider the person gave up; returns where to send the browser, or null when that failed or was refused */
export async function abortOidc(uid: string, post: ContinueDeps['post'], apiOrigin: string): Promise<string | null> {
  try {
    const reply = await post(abortPath(uid));
    const url = reply.status === 200 ? reply.body.redirectTo : undefined;
    return url && isProviderUrl(url, apiOrigin) ? url : null;
  } catch {
    return null;
  }
}
