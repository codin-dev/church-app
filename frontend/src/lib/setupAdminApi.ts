import { API_BASE } from './apiBase';
import { readStoredAccessToken, renewAfter401 } from './authSession';
import { LOGIN_BACK_TO_SETUP, type ApiResult, type SetupStatus, type SetupStep, type SetupStepState } from './setup';
import type { DomainCheck } from './setupSteps';

/** Every call here is made by the administrator who just created the account; network errors are thrown. */
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
export type SettingsMap = Record<string, string | boolean | undefined>;

async function send<T>(method: Method, path: string, body?: unknown, timeoutMs?: number): Promise<ApiResult<T>> {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const attempt = (token: string | null) =>
    fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
    });
  const sentWith = readStoredAccessToken();
  let response = await attempt(sentWith);
  if (response.status === 401) {
    const renewed = await renewAfter401(sentWith);
    if (renewed.status === 'refreshed') response = await attempt(renewed.accessToken);
    else if (renewed.status === 'rejected') window.location.assign(LOGIN_BACK_TO_SETUP);
  }
  let payload: { data?: T; message?: string } = {};
  try {
    payload = await response.json();
  } catch {
    // an empty or non-JSON reply keeps the status as the only signal
  }
  if (!response.ok) return { ok: false, status: response.status, message: payload.message ?? '' };
  return { ok: true, data: payload.data as T };
}

const FOUR_MINUTES = 4 * 60 * 1000;
const TWELVE_MINUTES = 12 * 60 * 1000;

export type LeaderInput = { firstName: string; lastName: string; gender: 'M' | 'F'; birthDate: string; isAdmin: boolean };
export type BackupResult = { file: string; sizeBytes: number; sameServer: boolean };
export type DomainApplied = { proxy: 'applied' | 'not_configured'; certificate: boolean; url: string };

export const setupAdminApi = {
  setStep: (step: SetupStep, state: SetupStepState) => send<SetupStatus>('PUT', `/setup/steps/${step}`, { state }),
  applyTemplate: (key: string) => send<{ key: string }>('POST', '/setup/template', { key }),
  createLeader: (input: LeaderInput) => send<{ memberId: number }>('POST', '/setup/leader', input),
  checkDomain: (domain: string) => send<DomainCheck>('POST', '/setup/domain/check', { domain }, 30_000),
  applyDomain: (domain: string) => send<DomainApplied>('POST', '/setup/domain/apply', { domain }, FOUR_MINUTES),
  runBackup: () => send<BackupResult>('POST', '/setup/backup/run', undefined, TWELVE_MINUTES),
  acknowledgeLegal: () => send<{ acknowledged: boolean }>('POST', '/setup/legal-acknowledgement'),
  complete: () => send<{ required: boolean }>('POST', '/setup/complete'),
  getSettings: () => send<SettingsMap>('GET', '/settings'),
  /** A partial body only writes the keys it carries; the others stay as they are. */
  putSettings: (values: Record<string, string>) => send<SettingsMap>('PUT', '/settings', values),
  uploadLogo: (file: File) => {
    const form = new FormData();
    form.append('logo', file);
    return send<unknown>('POST', '/settings/logo', form);
  },
  deleteLogo: () => send<unknown>('DELETE', '/settings/logo'),
  me: () => send<{ email?: string }>('GET', '/auth/me'),
};
