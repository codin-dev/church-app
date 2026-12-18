import { describe, expect, it } from 'vitest';
import { hasEmailFormat } from '../../utils/emailFormat';
import { mergeSmsSecrets } from '../smsSecrets';

describe('input validation', () => {
  it('accepts ordinary emails and rejects malformed or oversized inputs', () => {
    expect(hasEmailFormat('user+test@sub.example.com')).toBe(true);
    expect(hasEmailFormat('a'.repeat(243) + '@example.com')).toBe(true);
    expect(hasEmailFormat('a'.repeat(244) + '@example.com')).toBe(false);
    expect(hasEmailFormat('a@' + 'x.'.repeat(100_000) + ' ')).toBe(false);
    for (const value of ['user@example', 'user@.com', 'user@site.', 'user@@example.com', 'a b@example.com', 'user@' + '.'.repeat(100_000)]) {
      expect(hasEmailFormat(value)).toBe(false);
    }
  });

  it('drops prototype keys and client flags while keeping the saved API key', () => {
    const input = JSON.parse('{"unexpected":1,"__proto__":{},"constructor":{},"prototype":{},"apiKey_set":true,"apiKey":""}');
    const config = mergeSmsSecrets({ apiKey: 'example' }, input);
    expect(Object.keys(config)).toEqual(['apiKey']);
    expect(Object.getPrototypeOf(config)).toBe(Object.prototype);
  });
});
