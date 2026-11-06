'use client';

import { useEffect, useState } from 'react';
import { EMPTY_CHURCH_IDENTITY, parseChurchIdentity, type ChurchIdentity } from '@/lib/churchIdentity';
import { API_BASE } from '@/lib/apiBase';

const STALE_AFTER_MS = 60_000;

let current: ChurchIdentity | null = null;
let loadedAt = 0;
// Whether a first request has finished, and whether the last one failed with nothing to fall back on
let settled = false;
let failed = false;
let inFlight: Promise<ChurchIdentity> | null = null;
let generation = 0;
const listeners = new Set<() => void>();

async function requestIdentity(): Promise<ChurchIdentity> {
  if (!API_BASE) return EMPTY_CHURCH_IDENTITY;
  const response = await fetch(`${API_BASE}/public/church`);
  if (!response.ok) throw new Error('Identity request failed');
  return parseChurchIdentity(await response.json());
}

// One request at a time, shared by every caller. A failed request keeps the value already shown.
function fetchIdentity(): Promise<ChurchIdentity> {
  if (inFlight) return inFlight;
  const mine = ++generation;
  const request: Promise<ChurchIdentity> = requestIdentity()
    .then(next => {
      if (mine === generation) { current = next; loadedAt = Date.now(); settled = true; failed = false; }
      return current ?? next;
    })
    .catch(() => {
      if (mine === generation) { loadedAt = Date.now(); settled = true; failed = current === null; }
      return current ?? EMPTY_CHURCH_IDENTITY;
    })
    .finally(() => {
      if (inFlight === request) inFlight = null;
    });
  inFlight = request;
  return request;
}

// Loaded once per page load; kept fresh by refresh and by coming back to a stale tab.
function loadChurchIdentity(): Promise<ChurchIdentity> {
  return settled ? Promise.resolve(current ?? EMPTY_CHURCH_IDENTITY) : fetchIdentity();
}

function notifyListeners(): void {
  listeners.forEach(listener => listener());
}

/** Reads the identity again and tells every mounted component (after settings changed). */
export function refreshChurchIdentity(): void {
  inFlight = null;
  void fetchIdentity().then(notifyListeners);
}

/** Reads the identity again when a tab becomes visible and the loaded one is older than a minute. */
export function refreshChurchIdentityIfStale(now: number = Date.now()): void {
  if (now - loadedAt <= STALE_AFTER_MS) return;
  void fetchIdentity().then(notifyListeners);
}

/** Church identity from settings, whether it has been read yet (empty values until it is), and whether reading it failed. */
export function useChurchIdentityState(): { identity: ChurchIdentity; loaded: boolean; failed: boolean } {
  const [state, setState] = useState<{ identity: ChurchIdentity; loaded: boolean; failed: boolean }>(
    { identity: EMPTY_CHURCH_IDENTITY, loaded: false, failed: false });

  useEffect(() => {
    let active = true;
    const read = () => {
      loadChurchIdentity().then(loaded => {
        if (active) setState({ identity: loaded, loaded: true, failed });
      });
    };
    read();
    listeners.add(read);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshChurchIdentityIfStale();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      listeners.delete(read);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return state;
}

/** Church identity from settings; empty values until loaded (or if unavailable). */
export function useChurchIdentity(): ChurchIdentity {
  return useChurchIdentityState().identity;
}
