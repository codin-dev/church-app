export interface PublicUrlConfig {
  frontendUrl: string;
  rpId: string;
  origin: string;
  emailFrom: string;
  vapidSubject: string;
}

type Env = Record<string, string | undefined>;

const LOCAL_URL = 'http://localhost:3001';

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'localhost';
  }
}

/** The domain saved by the setup wizard (public_domain). Set at startup and when the wizard applies a domain. */
let savedDomain: string | null = null;

export function setSavedDomain(domain: string | null): void {
  savedDomain = domain;
}

/**
 * Everything that depends on the public address of the install. The domain saved by the wizard wins over
 * PUBLIC_URL; the other variables stay available as explicit overrides (FRONTEND_URL included).
 */
export function publicUrlConfig(env: Env = process.env, domain: string | null = savedDomain): PublicUrlConfig {
  const publicUrl = domain ? `https://${domain}` : (env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  const base = publicUrl || LOCAL_URL;
  const host = hostOf(base);
  const emailFrom = env.EMAIL_FROM || `noreply@${host}`;
  return {
    frontendUrl: env.FRONTEND_URL || base,
    rpId: env.WEBAUTHN_RP_ID || host,
    origin: env.WEBAUTHN_ORIGIN || base,
    emailFrom,
    vapidSubject: env.VAPID_SUBJECT || `mailto:${emailFrom}`,
  };
}

/** One scheme, a real host: a doubled scheme or a host without a dot (except localhost) is a typo that would break links, passkeys and push */
function isUsablePublicUrl(value: string): boolean {
  if (!/^https?:\/\/[^/]/i.test(value) || value.replace(/^https?:\/\//i, '').includes('://')) return false;
  try {
    const url = new URL(value);
    // A path, query or fragment would break the Host() rule of the proxy and every link made from the address
    if ((url.pathname !== '/' && url.pathname !== '') || url.search || url.hash) return false;
    return url.hostname === 'localhost' || url.hostname.includes('.');
  } catch {
    return false;
  }
}

/**
 * A port written after a real host (the default one too, which URL() would hide). Traefik's Host() rule compares the
 * bare host name, so https://exemplu.ro:8443 would never match a route on Coolify. Only localhost may carry one (local runs).
 */
function hasPortOnRealHost(value: string): boolean {
  const authority = value.replace(/^https?:\/\//i, '').split(/[/?#]/)[0];
  if (!/:\d*$/.test(authority.replace(/^\[[^\]]*\]/, ''))) return false;
  try {
    return new URL(value).hostname !== 'localhost';
  } catch {
    return true;
  }
}

/**
 * In production the install must know its own address: without it, links in emails, passkeys and push messages
 * would silently point at localhost. Called at startup, never while the config is read, so tests and dev stay free.
 */
export function assertPublicUrlConfigured(env: Env = process.env): void {
  if (env.NODE_ENV !== 'production') return;
  const given = (env.PUBLIC_URL || '').trim();
  if (given && !isUsablePublicUrl(given)) {
    throw new Error(`PUBLIC_URL nu este o adresă validă: „${given}". Scrieți adresa întreagă, o singură dată, de exemplu https://biserica.exemplu.ro (în Coolify, APP_DOMAIN este doar numele, fără https:// și fără cale).`);
  }
  // Only on Coolify, marked by DEPLOY_PLATFORM in compose.coolify.yml: the bundled Caddy answers on HTTP_PORT (which
  // install.sh writes into PUBLIC_URL), and a proxy managed by hand (the legacy compose behind nginx) may serve a port
  const onCoolify = (env.DEPLOY_PLATFORM || '').trim().toLowerCase() === 'coolify';
  if (given && onCoolify && hasPortOnRealHost(given)) {
    throw new Error(`APP_DOMAIN must be a bare host name, without a port: „${given}". Adresa nu poate avea port, pentru că regula Host() a proxy-ului nu s-ar potrivi cu ea. Scrieți doar numele, de exemplu biserica.exemplu.ro (în Coolify, APP_DOMAIN fără :port).`);
  }
  if ((env.PUBLIC_URL || '').trim() || (env.FRONTEND_URL || '').trim()) return;
  throw new Error(
    'PUBLIC_URL is not set. In production, set PUBLIC_URL (or at least FRONTEND_URL) to the address people use to open the site, for example https://church.example.org'
  );
}
