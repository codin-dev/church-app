import { describe, expect, it } from 'vitest';
import { decryptEmailPassword, encryptEmailPassword } from '../EmailSettingsService';

const key = Buffer.from('a'.repeat(64), 'hex');

describe('email credential encryption', () => {
  it('round-trips credentials without storing plaintext', () => {
    const password = 'gmail-app-password';
    const encrypted = encryptEmailPassword(password, key);

    expect(encrypted).not.toContain(password);
    expect(decryptEmailPassword(encrypted, key)).toBe(password);
  });

  it('uses a fresh initialization vector for each encryption', () => {
    const first = encryptEmailPassword('gmail-app-password', key);
    const second = encryptEmailPassword('gmail-app-password', key);

    expect(first).not.toBe(second);
  });

  it('rejects modified ciphertext', () => {
    const [iv, tag, ciphertext] = encryptEmailPassword('gmail-app-password', key).split(':');
    // Flip the last byte: overwriting it with a fixed value leaves it unchanged 1 time in 256
    const lastByte = (parseInt(ciphertext.slice(-2), 16) ^ 0xff).toString(16).padStart(2, '0');
    const modified = `${iv}:${tag}:${ciphertext.slice(0, -2)}${lastByte}`;

    expect(() => decryptEmailPassword(modified, key)).toThrow();
  });
});
