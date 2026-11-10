import { describe, expect, it } from 'vitest';
import { checkStartupKeys } from '../startupChecks';

describe('checkStartupKeys', () => {
  it('accepts a 64-character hexadecimal key', () => {
    expect(checkStartupKeys({ EMAIL_SETTINGS_ENCRYPTION_KEY: 'ab12'.repeat(16) })).toEqual([]);
  });

  it.each([63, 128])('refuses a key of %i characters', (length) => {
    const problems = checkStartupKeys({ EMAIL_SETTINGS_ENCRYPTION_KEY: 'a'.repeat(length) });
    expect(problems).toEqual(['EMAIL_SETTINGS_ENCRYPTION_KEY trebuie să aibă exact 64 de caractere hexazecimale.']);
  });

  it('refuses a missing or non-hexadecimal key', () => {
    expect(checkStartupKeys({})).toHaveLength(1);
    expect(checkStartupKeys({ EMAIL_SETTINGS_ENCRYPTION_KEY: 'z'.repeat(64) })).toHaveLength(1);
  });
});
