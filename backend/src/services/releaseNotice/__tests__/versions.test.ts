import { describe, expect, it } from 'vitest';
import { compareVersions, isReleaseVersion } from '../versions';

describe('isReleaseVersion', () => {
  it('accepts X.Y.Z only', () => {
    expect(isReleaseVersion('1.4.1')).toBe(true);
    expect(isReleaseVersion('dev')).toBe(false);
    expect(isReleaseVersion('source-abc')).toBe(false);
    expect(isReleaseVersion('1.4')).toBe(false);
    expect(isReleaseVersion('1.4.1-rc1')).toBe(false);
  });
});

describe('compareVersions', () => {
  it('compares numerically, not as strings', () => {
    expect(compareVersions('1.10.0', '1.9.3')).toBeGreaterThan(0);
    expect(compareVersions('1.9.3', '1.10.0')).toBeLessThan(0);
    expect(compareVersions('2.0.0', '1.99.99')).toBeGreaterThan(0);
  });

  it('returns 0 for equal versions', () => {
    expect(compareVersions('1.4.1', '1.4.1')).toBe(0);
  });
});
