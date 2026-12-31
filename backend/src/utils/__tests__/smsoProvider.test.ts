import { beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.fn();

vi.mock('axios', () => ({
  default: {
    create: () => ({
      post,
      get: vi.fn(),
      interceptors: { response: { use: vi.fn() } },
    }),
  },
}));

import { SMSOProvider } from '../providers/SMSOProvider';

// SMSO's POST /send accepts only these values for `type`.
const ALLOWED_TYPES = ['marketing', 'transactional', 'otp'];

describe('SMSOProvider', () => {
  const provider = new SMSOProvider({ apiKey: 'test-key', senderId: '4000' } as never);

  beforeEach(() => {
    post.mockReset();
    post.mockResolvedValue({ data: { responseToken: 'tok' } });
  });

  it('sends plain messages with an allowed type (transactional)', async () => {
    await expect(provider.sendMessage('+40700000000', 'Salut')).resolves.toBe(true);
    const params = post.mock.calls[0][1] as URLSearchParams;
    expect(params.get('type')).toBe('transactional');
    expect(ALLOWED_TYPES).toContain(params.get('type'));
  });

  it('sends verification codes with type otp', async () => {
    await expect(provider.sendVerificationCode('+40700000000', '123456')).resolves.toBe(true);
    const params = post.mock.calls[0][1] as URLSearchParams;
    expect(params.get('type')).toBe('otp');
  });

  it('distinguishes rejection from uncertain acceptance', async () => {
    post.mockRejectedValueOnce({ response: { status: 429 } }).mockRejectedValueOnce({ code: 'ETIMEDOUT' })
      .mockResolvedValueOnce({ data: {} });
    await expect(provider.sendMessage('+40700000000', 'Test')).resolves.toBe(false);
    await expect(provider.sendMessage('+40700000000', 'Test')).rejects.toThrow('Unconfirmed');
    await expect(provider.sendVerificationCode('+40700000000', '123456')).rejects.toThrow('Unconfirmed');
  });
});
