import { INSTANCE_ID } from './instance';

/**
 * True only when `<baseUrl>/health` answers 200 with JSON status "ok" and this process's instance id.
 * Redirects are refused and any network or TLS error is a plain false.
 */
export async function probeHealth(baseUrl: string, timeoutMs: number, instanceId: string = INSTANCE_ID, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await fetchImpl(`${baseUrl}/health`, { redirect: 'error', signal: AbortSignal.timeout(Math.max(1, timeoutMs)) });
    if (response.status !== 200) return false;
    const body = (await response.json()) as { status?: unknown; instanceId?: unknown } | null;
    return body?.status === 'ok' && body.instanceId === instanceId;
  } catch {
    return false;
  }
}

/** The certificate check: HTTPS with normal TLS validation */
export const certificateReady = (host: string, timeoutMs: number, instanceId: string = INSTANCE_ID, fetchImpl: typeof fetch = fetch): Promise<boolean> =>
  probeHealth(`https://${host}`, timeoutMs, instanceId, fetchImpl);
