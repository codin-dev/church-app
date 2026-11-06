import { NextRequest, NextResponse } from 'next/server';
import { setupRedirect } from '@/lib/setup';

/**
 * First-run setup: while the backend says the setup is required, every page leads to /setup.
 * Once it says "complete" that answer is kept in memory (a finished setup never reopens), so an
 * existing install pays for one check after the process starts and none after that. "Required"
 * and "no answer" are kept only for a few seconds: every check counts against the API's rate limit (all requests
 * come from this one address), so a check per request would lock the wizard out of its own
 * calls. Any failure to get an answer lets the request through and is not kept.
 */
const CHECK_TIMEOUT_MS = 1500;

const ANSWER_TTL_MS = 5000;

let knownComplete = false;
let answerUntil = 0;
let lastAnswer: boolean | null = null;
/** One check in flight at a time: simultaneous requests share its answer. */
let inFlight: Promise<boolean | null> | null = null;

/** Where the server side reaches the API: INTERNAL_API_URL in Compose, or an absolute public URL. Null: not configured. */
function apiBase(): string | null {
  const internal = process.env.INTERNAL_API_URL;
  if (internal) return internal;
  const configured = process.env.NEXT_PUBLIC_API_URL;
  if (configured && /^https?:\/\//.test(configured)) return configured;
  return null;
}

/** true = setup required, false = complete, null = no answer. */
async function setupRequired(): Promise<boolean | null> {
  const base = apiBase();
  if (!base) return null; // no configured address: pass through
  try {
    const response = await fetch(`${base}/setup/status`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const body = await response.json();
    return typeof body?.data?.required === 'boolean' ? body.data.required : null;
  } catch {
    return null;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const redirect = (target: string) => NextResponse.redirect(new URL(target, request.url));

  let required: boolean | null;
  if (knownComplete) {
    required = false;
  } else if (Date.now() < answerUntil) {
    required = lastAnswer;
  } else {
    inFlight ??= setupRequired().finally(() => {
      inFlight = null;
    });
    required = await inFlight;
    if (required === false) knownComplete = true;
    else {
      // "required" and "no answer" are kept for a few seconds only
      lastAnswer = required;
      answerUntil = Date.now() + ANSWER_TTL_MS;
    }
  }
  const target = setupRedirect(pathname, required);
  return target ? redirect(target) : NextResponse.next();
}

// Not for _next, api or any file with an extension (icons, manifest, service worker, images)
export const config = {
  matcher: ['/((?!api(?:/|$)|_next/|.*\\..*).*)'],
};
