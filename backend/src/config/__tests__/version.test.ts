import { describe, expect, it } from 'vitest';
import { appVersion } from '../version';

describe('appVersion', () => {
  it('returns APP_VERSION trimmed', () => {
    expect(appVersion({ APP_VERSION: ' 1.4.2 ' })).toBe('1.4.2');
  });

  it('falls back to dev when unset or blank', () => {
    expect(appVersion({})).toBe('dev');
    expect(appVersion({ APP_VERSION: '   ' })).toBe('dev');
  });
});
