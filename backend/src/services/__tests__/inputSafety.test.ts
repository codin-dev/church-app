import { frontendOrigin } from '../../config/publicUrl';
import { ConsoleProvider } from '../../utils/providers/ConsoleProvider';
import { describe, expect, it, vi } from 'vitest';
import { hasEmailFormat } from '../../utils/emailFormat';
import { mergeSmsSecrets } from '../smsSecrets';
import { LocalStorageService } from '../storage/LocalStorageService';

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

  it('rejects directory traversal before writing or deleting a document', async () => {
    const storage = new LocalStorageService();
    const options = { folder: 'documents/1', filename: '../test.pdf', mimetype: 'application/pdf' };
    await expect(storage.upload(Buffer.alloc(0), options)).rejects.toThrow();
    await expect(storage.getFilePath('../test.pdf')).rejects.toThrow();
    await expect(storage.delete('../test.pdf')).rejects.toThrow();
  });
});

it('accepts only configured HTTP origins without credentials, paths or control characters', () => {
  expect(frontendOrigin('http://localhost:3001/')).toBe('http://localhost:3001');
  expect(frontendOrigin('https://EXAMPLE.com:443')).toBe('https://example.com');
  for (const value of ['javascript:alert(1)', '//example.com', 'https://user@example.com',
    'https://example.com/a', 'https://example.com?x', 'https://example.com#x', 'https://example.com\nADRESA=x']) {
    expect(() => frontendOrigin(value)).toThrow();
  }
});

it('keeps SMS output in development and escapes line breaks', async () => {
  const provider = new ConsoleProvider({});
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  try {
    vi.stubEnv('NODE_ENV', 'production');
    expect(await provider.sendVerificationCode('recipient', '123456')).toBe(false);
    expect(await provider.sendMessage('recipient', 'message')).toBe(false);
    expect(log).not.toHaveBeenCalled();
    vi.stubEnv('NODE_ENV', 'development');
    expect(await provider.sendMessage('recipient', 'line\r\nnext\u2028line')).toBe(true);
    expect(log.mock.calls[log.mock.calls.length - 1][1]).toBe('{"message":"line\\r\\nnext line"}');
    expect(await provider.sendVerificationCode('recipient', '123456')).toBe(true);
    expect(log.mock.calls[log.mock.calls.length - 1][1]).toBe('{"code":"123456"}');
  } finally {
    log.mockRestore();
    vi.unstubAllEnvs();
  }
});
