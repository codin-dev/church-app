import { describe, expect, it } from 'vitest';
import { assertPublicUrlConfigured, publicUrlConfig } from '../publicUrl';

describe('publicUrlConfig', () => {
  it('derives everything from PUBLIC_URL', () => {
    expect(publicUrlConfig({ PUBLIC_URL: 'https://exemplu.ro' })).toEqual({
      frontendUrl: 'https://exemplu.ro',
      rpId: 'exemplu.ro',
      origin: 'https://exemplu.ro',
      emailFrom: 'noreply@exemplu.ro',
      vapidSubject: 'mailto:noreply@exemplu.ro',
    });
  });

  it('explicit values win', () => {
    const result = publicUrlConfig({
      PUBLIC_URL: 'https://exemplu.ro',
      FRONTEND_URL: 'https://app.exemplu.ro',
      WEBAUTHN_RP_ID: 'altul.ro',
      WEBAUTHN_ORIGIN: 'https://altul.ro',
      EMAIL_FROM: 'office@altul.ro',
      VAPID_SUBJECT: 'mailto:push@altul.ro',
    });
    expect(result).toEqual({
      frontendUrl: 'https://app.exemplu.ro',
      rpId: 'altul.ro',
      origin: 'https://altul.ro',
      emailFrom: 'office@altul.ro',
      vapidSubject: 'mailto:push@altul.ro',
    });
  });

  it('has no third-party domain without PUBLIC_URL', () => {
    const result = publicUrlConfig({});
    expect(JSON.stringify(result)).toContain('localhost');
    expect(result.rpId).toBe('localhost');
    expect(result.emailFrom).toBe('noreply@localhost');
    expect(result.frontendUrl).toBe('http://localhost:3001');
  });

  it('ignores a trailing slash in PUBLIC_URL', () => {
    expect(publicUrlConfig({ PUBLIC_URL: 'https://exemplu.ro/' }).origin).toBe('https://exemplu.ro');
  });
});

describe('assertPublicUrlConfigured', () => {
  it('refuses a production start with neither PUBLIC_URL nor FRONTEND_URL', () => {
    expect(() => assertPublicUrlConfigured({ NODE_ENV: 'production' })).toThrow('PUBLIC_URL nu este setat');
    expect(() => assertPublicUrlConfigured({ NODE_ENV: 'production', PUBLIC_URL: '  ' })).toThrow('PUBLIC_URL');
  });

  it('accepts a production start with either one', () => {
    expect(() => assertPublicUrlConfigured({ NODE_ENV: 'production', PUBLIC_URL: 'https://exemplu.ro' })).not.toThrow();
    expect(() => assertPublicUrlConfigured({ NODE_ENV: 'production', FRONTEND_URL: 'https://exemplu.ro' })).not.toThrow();
  });

  it('refuses a production start with a doubled scheme or a host without a dot, in Romanian', () => {
    for (const PUBLIC_URL of ['https://https://exemplu.ro', 'https://http://exemplu.ro', 'https://biserica', 'https://exemplu.ro/cale', 'https://exemplu.ro?x=1', 'https://', 'exemplu.ro']) {
      expect(() => assertPublicUrlConfigured({ NODE_ENV: 'production', PUBLIC_URL }), PUBLIC_URL).toThrow('PUBLIC_URL nu este o adresă validă');
    }
  });

  it('accepts a dotted host, an IPv4 address, and localhost with or without a port', () => {
    for (const PUBLIC_URL of ['https://biserica.exemplu.ro', 'http://203.0.113.9', 'http://localhost:3001', 'http://localhost', 'https://exemplu.ro/']) {
      expect(() => assertPublicUrlConfigured({ NODE_ENV: 'production', PUBLIC_URL }), PUBLIC_URL).not.toThrow();
    }
  });

  it('refuses a port on a real host on Coolify (DEPLOY_PLATFORM=coolify): its Host() rule would never match', () => {
    for (const PUBLIC_URL of ['https://biserica.exemplu.ro:8443', 'http://203.0.113.9:8080', 'https://exemplu.ro:443/']) {
      expect(() => assertPublicUrlConfigured({ NODE_ENV: 'production', DEPLOY_PLATFORM: 'coolify', PUBLIC_URL }), PUBLIC_URL).toThrow('Adresa site-ului primită de la Coolify are port');
    }
  });

  // What the person sees in the backend log on Coolify: where to fix the domains, never a variable to edit
  const coolifyRefusal = (PUBLIC_URL?: string): string => {
    try {
      assertPublicUrlConfigured({ NODE_ENV: 'production', DEPLOY_PLATFORM: 'coolify', PUBLIC_URL });
    } catch (error) {
      return (error as Error).message;
    }
    throw new Error(`no refusal for ${PUBLIC_URL}`);
  };
  const FIX = 'În Coolify, la serviciul Frontend, scrieți domeniul ca https://<domeniu>, fără port și fără cale ' +
    '(de exemplu https://biserica.exemplu.ro), iar la serviciul Backend https://<domeniu>/api/v1. Apoi apăsați Redeploy.';

  it('on Coolify, a frontend domain with a port is refused with the Coolify domains to set, in Romanian', () => {
    expect(coolifyRefusal('https://biserica.exemplu.ro:8443')).toBe(
      `Adresa site-ului primită de la Coolify are port: „https://biserica.exemplu.ro:8443". Adresa nu poate avea port, pentru că proxy-ul Coolify nu ar mai găsi site-ul. ${FIX}`);
  });

  it('on Coolify, a frontend domain with a path is refused with the Coolify domains to set, in Romanian', () => {
    expect(coolifyRefusal('https://biserica.exemplu.ro/api/v1')).toBe(
      `Adresa site-ului primită de la Coolify nu este validă: „https://biserica.exemplu.ro/api/v1". ${FIX}`);
  });

  it('on Coolify, a missing frontend domain is refused with the Coolify domains to set, in Romanian', () => {
    expect(coolifyRefusal(undefined)).toBe(`Coolify nu a dat adresa site-ului: serviciul Frontend nu are domeniu. ${FIX}`);
    expect(coolifyRefusal('  ')).toBe(`Coolify nu a dat adresa site-ului: serviciul Frontend nu are domeniu. ${FIX}`);
  });

  it('on Coolify, no refusal names a variable or a Raw-mode setting', () => {
    for (const value of ['https://biserica.exemplu.ro:8443', 'https://biserica.exemplu.ro/cale', 'https://https://exemplu.ro', undefined]) {
      expect(coolifyRefusal(value)).not.toMatch(/APP_DOMAIN|PUBLIC_URL|FRONTEND_URL|ROUTER_NAME|Host\(\)|must be/);
    }
  });

  it('allows a port without the Coolify marker, even without CADDY_ADMIN_URL (a proxy managed by hand may serve one)', () => {
    for (const PUBLIC_URL of ['https://biserica.exemplu.ro:8443', 'http://203.0.113.9:8080']) {
      expect(() => assertPublicUrlConfigured({ NODE_ENV: 'production', PUBLIC_URL }), PUBLIC_URL).not.toThrow();
      expect(() => assertPublicUrlConfigured({ NODE_ENV: 'production', DEPLOY_PLATFORM: 'other', PUBLIC_URL }), PUBLIC_URL).not.toThrow();
    }
  });

  it('keeps the port of an install with its own Caddy (HTTP_PORT other than 80 on a test machine)', () => {
    const env = { NODE_ENV: 'production', CADDY_ADMIN_URL: 'http://caddy-admin:2019', PUBLIC_URL: 'http://203.0.113.9:8080' };
    expect(() => assertPublicUrlConfigured(env)).not.toThrow();
  });

  it('leaves development and test environments alone', () => {
    expect(() => assertPublicUrlConfigured({})).not.toThrow();
    expect(() => assertPublicUrlConfigured({ NODE_ENV: 'test' })).not.toThrow();
    expect(() => assertPublicUrlConfigured({ NODE_ENV: 'development' })).not.toThrow();
  });
});

describe('publicUrlConfig with a saved domain', () => {
  it('uses the saved domain over PUBLIC_URL', () => {
    const result = publicUrlConfig({ PUBLIC_URL: 'http://localhost:3001' }, 'biserica.exemplu.ro');
    expect(result.frontendUrl).toBe('https://biserica.exemplu.ro');
    expect(result.rpId).toBe('biserica.exemplu.ro');
    expect(result.emailFrom).toBe('noreply@biserica.exemplu.ro');
  });

  it('keeps FRONTEND_URL as an explicit override', () => {
    const result = publicUrlConfig({ FRONTEND_URL: 'https://app.exemplu.ro' }, 'biserica.exemplu.ro');
    expect(result.frontendUrl).toBe('https://app.exemplu.ro');
    expect(result.origin).toBe('https://biserica.exemplu.ro');
  });
});
