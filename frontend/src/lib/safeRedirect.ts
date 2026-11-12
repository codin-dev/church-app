const BASE = 'https://app.invalid';

/**
 * Where to go after signing in. `value` comes from the URL (`?redirectUrl=`), so anyone can craft it:
 * only a path inside this app is kept. Anything else (another site, `//host`, `javascript:`, `data:`)
 * gives `fallback`.
 */
export function safeRedirectPath(value: string | null | undefined, fallback = '/dashboard'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback;
  // Browsers drop tabs and newlines from URLs, so "/\t/host" would become "//host"
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return fallback;
  try {
    const url = new URL(value, BASE);
    if (url.origin !== BASE) return fallback;
    const path = `${url.pathname}${url.search}${url.hash}`;
    return /%0[ad]/i.test(path) ? fallback : path;
  } catch {
    return fallback;
  }
}
