export const CONNECT_FAILED = 'Conectarea la biblioteca de cântări nu a reușit. Încearcă din nou.';

export interface OidcPostReply {
  status: number;
  body: { redirectTo?: string; error?: string };
}

export interface ContinueDeps {
  hasToken(): boolean;
  post(path: string): Promise<OidcPostReply>;
}

export type ContinueResult =
  | { kind: 'redirect'; url: string }
  | { kind: 'login'; url: string }
  | { kind: 'error'; message: string };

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
  let reply: OidcPostReply;
  try {
    reply = await deps.post(confirmPath(uid));
  } catch {
    return { kind: 'error', message: CONNECT_FAILED };
  }
  if (reply.status === 401) return { kind: 'login', url: loginUrl(uid) };
  if (reply.status === 200 && reply.body.redirectTo) return { kind: 'redirect', url: reply.body.redirectTo };
  if (reply.status === 410 && reply.body.error) return { kind: 'error', message: reply.body.error };
  return { kind: 'error', message: CONNECT_FAILED };
}

/** Tells the provider the person gave up; returns where to send the browser, or null when that failed */
export async function abortOidc(uid: string, post: ContinueDeps['post']): Promise<string | null> {
  try {
    const reply = await post(abortPath(uid));
    return reply.status === 200 && reply.body.redirectTo ? reply.body.redirectTo : null;
  } catch {
    return null;
  }
}
