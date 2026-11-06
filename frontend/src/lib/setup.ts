/**
 * First-run setup wizard: the fixed list of steps, the pure helpers and the calls to /setup.
 * No imports on purpose: the node test loads this file as it is.
 */

/** The order of the wizard. Matches SETUP_STEPS in the backend (SetupService). */
export const SETUP_STEPS = ['admin', 'church', 'appearance', 'servants', 'domain', 'email', 'backup', 'documents'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
export type SetupStepState = 'done' | 'skipped';
export type SetupSteps = Partial<Record<SetupStep, SetupStepState>>;

/** Short name for the step list and the question shown as the heading of the step. */
export const SETUP_STEP_TEXT: Record<SetupStep, { label: string; title: string }> = {
  admin: { label: 'Contul tău', title: 'Cine va administra aplicația?' },
  church: { label: 'Biserica', title: 'Cum arată biserica ta?' },
  appearance: { label: 'Aspect', title: 'Ce culori îți plac?' },
  servants: { label: 'Slujitori', title: 'Cine slujește în biserică?' },
  domain: { label: 'Adresa', title: 'Ce adresă vor folosi membrii?' },
  email: { label: 'Email', title: 'De unde pleacă mesajele?' },
  backup: { label: 'Copii de siguranță', title: 'Cum îți păstrezi datele în siguranță?' },
  documents: { label: 'Documente', title: 'Ai citit documentele legale?' },
};

/** Steps the backend demands before it lets the setup finish; it stays the authority and names what is missing. */
const REQUIRED_TO_FINISH: readonly SetupStep[] = ['admin', 'church', 'servants', 'documents'];

/** The steps the person may skip: the others are refused by the backend. */
export function canSkip(step: SetupStep): boolean {
  return !REQUIRED_TO_FINISH.includes(step);
}

/**
 * The steps shown. When the proxy is managed elsewhere (Coolify) the address is set there, not in the app,
 * so the domain step is left out; the install keeps using PUBLIC_URL. The step is not one the backend requires to finish.
 */
export function visibleSteps(proxyManaged: boolean): readonly SetupStep[] {
  return proxyManaged ? SETUP_STEPS.filter(step => step !== 'domain') : SETUP_STEPS;
}

/** The step to show: the given one, or the next shown one when it is not shown (the domain step with the proxy managed elsewhere). */
export function settleStep(step: SetupStep, proxyManaged: boolean): SetupStep {
  const shown = visibleSteps(proxyManaged);
  if (shown.includes(step)) return step;
  return SETUP_STEPS.slice(SETUP_STEPS.indexOf(step) + 1).find(next => shown.includes(next)) ?? shown[shown.length - 1];
}

/**
 * The step after a move. The move starts from the step that is shown (a hidden current one is settled first, so
 * Continue from a hidden domain step lands after the one the person saw). The first step is skipped once the
 * administrator exists.
 */
export function moveStep(current: SetupStep, direction: 'back' | 'next', proxyManaged: boolean, adminExists: boolean): SetupStep {
  const order = visibleSteps(proxyManaged);
  const index = order.indexOf(settleStep(current, proxyManaged)) + (direction === 'next' ? 1 : -1);
  const first = adminExists ? 1 : 0;
  return order[Math.min(Math.max(index, first), order.length - 1)];
}

/** The steps left out so far, in the wizard's order. */
export function skippedSteps(steps: SetupSteps): SetupStep[] {
  return SETUP_STEPS.filter(step => steps[step] === 'skipped');
}

/** After the setup closes, these two have no page in Settings: whoever administers the server does them. */
const SERVER_STEPS: readonly SetupStep[] = ['domain', 'backup'];

/** The skipped steps split by who can do them later. */
export function splitSkipped(steps: SetupSteps, proxyManaged = false): { settings: SetupStep[]; server: SetupStep[] } {
  const skipped = skippedSteps(steps).filter(step => visibleSteps(proxyManaged).includes(step));
  return { settings: skipped.filter(step => !SERVER_STEPS.includes(step)), server: skipped.filter(step => SERVER_STEPS.includes(step)) };
}

/** The first step that is neither done nor skipped, or null when all are settled. */
export function nextStep(steps: SetupSteps, proxyManaged = false): SetupStep | null {
  return visibleSteps(proxyManaged).find(step => !steps[step]) ?? null;
}

/** True when the steps the finish button depends on are all done (skipping does not count). */
export function canFinish(steps: SetupSteps): boolean {
  return REQUIRED_TO_FINISH.every(step => steps[step] === 'done');
}

/** The one-time code in a query string such as "?code=K7QM-2XPA"; null when the address carries none. */
export function codeFromSearch(search: string): string | null {
  return new URLSearchParams(search).get('code');
}

/** Upper case, no separators, then XXXX-XXXX again; the same rule the backend applies. */
export function normalizeSetupCode(raw: string): string {
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return compact.length > 4 ? `${compact.slice(0, 4)}-${compact.slice(4)}` : compact;
}

/** Where the wizard sends people who have to sign in: the login brings them back here. */
export const LOGIN_BACK_TO_SETUP = '/login?redirectUrl=/setup';

/** Public pages the documents step links to: reachable during the setup so the administrator can read the texts. */
const READABLE_DURING_SETUP = ['/privacy-policy', '/terms-of-service'];

function underPath(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

/**
 * Where the middleware sends a request, or null to let it through. While the setup is required
 * every page leads to /setup except /login (an administrator without a session must be able to
 * sign in); once it is complete /setup leads to /login. No answer means no redirect.
 */
export function setupRedirect(pathname: string, required: boolean | null): '/setup' | '/login' | null {
  if (required === null) return null;
  if (!required) return underPath(pathname, '/setup') ? '/login' : null;
  if (underPath(pathname, '/setup') || underPath(pathname, '/login')) return null;
  return READABLE_DURING_SETUP.some(path => underPath(pathname, path)) ? null : '/setup';
}

/** `proxyManaged`: the domain and HTTPS are handled outside the app (no CADDY_ADMIN_URL), so there is no domain step. */
export type SetupStatus = { required: boolean; adminExists: boolean; steps: SetupSteps; proxyManaged?: boolean };
export type SetupSession = { accessToken: string; refreshToken: string };

/** Mirrors EMAIL_TAKEN_MESSAGE in the backend: the one 409 that happens before the code is spent. */
export const EMAIL_TAKEN_MESSAGE = 'Există deja un cont cu această adresă de email.';

export type AdminFailure =
  /** Nothing was created, the form can be corrected and sent again. */
  | { kind: 'retry'; message: string }
  /** The code was wrong: back to the code. */
  | { kind: 'wrong_code'; message: string }
  /** The administrator may exist already (the code is spent): go to the login, never retry. */
  | { kind: 'maybe_created'; message: string }
  /** The reply never came: the request may or may not have been processed. */
  | { kind: 'unreachable'; message: string };

/** For someone who lost the race: another person may have created the account just before. */
export const ADMIN_EXISTS_NOTICE = 'Contul de administrator a fost deja creat, poate chiar acum de altcineva. Dacă ți-ai ales tu adresa și parola, intră în cont. Dacă nu, cere ajutor persoanei care a pornit aplicația.';
const MAYBE_CREATED_MESSAGE = ADMIN_EXISTS_NOTICE;

/** What an error reply from POST /setup/admin means. 409 (other than email taken) and 5xx may follow a successful claim. */
export function classifyAdminFailure(status: number, message: string): AdminFailure {
  if (status === 409 && message === EMAIL_TAKEN_MESSAGE) return { kind: 'retry', message };
  if (status === 403) return { kind: 'wrong_code', message: message || 'Codul de configurare nu este corect.' };
  if (status === 400 || status === 429) return { kind: 'retry', message: message || 'Verifică datele și încearcă din nou.' };
  return { kind: 'maybe_created', message: MAYBE_CREATED_MESSAGE };
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

/** The browser's API base (already includes /api/v1); same value as lib/apiBase.ts. */
function base(): string {
  return process.env.NEXT_PUBLIC_API_URL || '/api/v1';
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<ApiResult<T>> {
  const response = await fetch(`${base()}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
  let payload: { data?: T; message?: string } = {};
  try {
    payload = await response.json();
  } catch {
    // an empty or non-JSON reply keeps the status as the only signal
  }
  if (!response.ok) return { ok: false, status: response.status, message: payload.message ?? '' };
  return { ok: true, data: payload.data as T };
}

/** Network errors are thrown; callers decide what an unreachable server means for them. */
export const setupApi = {
  status: () => call<SetupStatus>('GET', '/setup/status'),
  verifyCode: (code: string) => call<{ valid: boolean }>('POST', '/setup/verify-code', { code }),
  createAdmin: (input: { code: string; email: string; password: string }) =>
    call<SetupSession & { user: unknown }>('POST', '/setup/admin', input),
};
