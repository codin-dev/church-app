import { api } from '../api';
import { API_BASE } from '../apiBase';
import { readStoredAccessToken, renewAfter401 } from '../authSession';

/** The id of the Settings card, for links to it. */
export const RECOVERY_KIT_ANCHOR = 'kit-recuperare';

/** Fired on window after a kit was saved, so the reminder banner checks again. */
export const RECOVERY_KIT_DOWNLOADED_EVENT = 'recovery-kit:downloaded';

/** Whether the last kit downloaded still holds the current secrets. */
export async function getRecoveryKitStatus(): Promise<{ upToDate: boolean }> {
  const response = await api.get<{ upToDate: boolean }>('/recovery-kit/status');
  if (!response.success || !response.data) throw new Error('Starea kitului de recuperare nu a putut fi citită.');
  return response.data;
}

/** The server's answer to a wrong password; the session itself is fine. Mirrors RecoveryKitController. */
const WRONG_PASSWORD = 'wrong_password';

async function serverMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json();
    return typeof body?.message === 'string' && body.message ? body.message : fallback;
  } catch {
    return fallback;
  }
}

function fileNameOf(response: Response): string {
  const match = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '');
  return match ? match[1] : 'kit-recuperare.txt';
}

/**
 * Asks the server for the kit (the password is checked again there) and saves it as a file. The JSON client
 * cannot return a file, so this fetches directly and renews the session once on 401 like the client does,
 * except for a wrong password (also a 401, marked with a code), which ends with the server's message.
 */
export async function downloadRecoveryKit(password: string): Promise<void> {
  const request = (token: string | null) => fetch(`${API_BASE}/recovery-kit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ password }),
    cache: 'no-store',
  });
  const usedToken = readStoredAccessToken();
  let response = await request(usedToken);
  const wrongPassword = response.status === 401 && (await response.clone().json().catch(() => null))?.code === WRONG_PASSWORD;
  if (response.status === 401 && !wrongPassword) {
    const renewed = await renewAfter401(usedToken);
    if (renewed.status === 'refreshed') response = await request(renewed.accessToken);
  }
  if (!response.ok) throw new Error(await serverMessage(response, 'Kitul de recuperare nu a putut fi descărcat. Încercați din nou.'));
  const blob = await response.blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileNameOf(response);
  link.click();
  // Some browsers start the download after click() returns; revoking at once can cancel it.
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  window.dispatchEvent(new Event(RECOVERY_KIT_DOWNLOADED_EVENT));
}
