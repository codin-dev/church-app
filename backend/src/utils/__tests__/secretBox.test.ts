import { randomBytes } from 'crypto';
import { describe, expect, it } from 'vitest';
import { isSealed, openSecret, sealSecret } from '../secretBox';

const key = randomBytes(32);

describe('secretBox', () => {
  it('seals a secret so the stored text does not contain it, and opens it again', () => {
    const sealed = sealSecret('sk-ant-example-key', key);
    expect(sealed.startsWith('enc:v1:')).toBe(true);
    expect(sealed).not.toContain('sk-ant-example-key');
    expect(isSealed(sealed)).toBe(true);
    expect(openSecret(sealed, key)).toBe('sk-ant-example-key');
  });

  it('gives back a value saved before encryption as it is', () => {
    expect(isSealed('plain-old-key')).toBe(false);
    expect(openSecret('plain-old-key', key)).toBe('plain-old-key');
    expect(openSecret('', key)).toBe('');
  });

  it('refuses to open with another key', () => {
    expect(() => openSecret(sealSecret('x', key), randomBytes(32))).toThrow();
  });
});
