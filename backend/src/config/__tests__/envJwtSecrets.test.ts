import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PRODUCTION_ENV: Record<string, string> = {
  NODE_ENV: 'production',
  JWT_SECRET: 'a-real-secret',
  JWT_REFRESH_SECRET: 'a-real-refresh-secret',
  PUBLIC_CERTIFICATE_VERIFICATION_SECRET: 'x'.repeat(40),
};

async function loadEnv(overrides: Record<string, string>) {
  vi.resetModules();
  for (const [key, value] of Object.entries({ ...PRODUCTION_ENV, ...overrides })) vi.stubEnv(key, value);
  return import('../env');
}

describe('JWT secrets in production', () => {
  beforeEach(() => vi.unstubAllEnvs());
  afterEach(() => vi.unstubAllEnvs());

  it('refuses a blank JWT_SECRET', async () => {
    await expect(loadEnv({ JWT_SECRET: '' })).rejects.toThrow('JWT_SECRET must be configured');
  });

  it('refuses the public default JWT_SECRET', async () => {
    await expect(loadEnv({ JWT_SECRET: 'change-this-secret' })).rejects.toThrow('JWT_SECRET must be configured');
  });

  it('refuses a blank JWT_REFRESH_SECRET', async () => {
    await expect(loadEnv({ JWT_REFRESH_SECRET: '  ' })).rejects.toThrow('JWT_REFRESH_SECRET must be configured');
  });

  it('refuses the public default JWT_REFRESH_SECRET', async () => {
    await expect(loadEnv({ JWT_REFRESH_SECRET: 'change-refresh-secret' })).rejects.toThrow('JWT_REFRESH_SECRET must be configured');
  });

  it('accepts any other value, short ones included', async () => {
    const { config } = await loadEnv({ JWT_SECRET: 'short', JWT_REFRESH_SECRET: 'tiny' });
    expect(config.jwt.secret).toBe('short');
  });

  it('keeps the development fallback outside production', async () => {
    const { config } = await loadEnv({ NODE_ENV: 'development', JWT_SECRET: '', JWT_REFRESH_SECRET: '' });
    expect(config.jwt.secret).toBe('change-this-secret');
  });
});
