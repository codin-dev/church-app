import { createHash } from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query, findByEmail, sendPasswordResetEmail, setPassword } = vi.hoisted(() => ({
  query: vi.fn(), findByEmail: vi.fn(), sendPasswordResetEmail: vi.fn(), setPassword: vi.fn(),
}));
vi.mock('../../config/database', () => ({ pool: { query, connect: async () => ({ query, release: vi.fn() }) } }));
vi.mock('../../repositories/UserRepository', () => ({
  UserRepository: vi.fn(function UserRepository() { return { findByEmail }; }),
}));
vi.mock('../EmailService', () => ({
  EmailService: vi.fn(function EmailService() { return { sendPasswordResetEmail }; }),
}));
vi.mock('../TemporaryPassword', async importOriginal => ({
  ...(await importOriginal<object>()), setPasswordAndGrantPendingRole: setPassword,
}));

import { AuthService } from '../AuthService';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const callsTo = (marker: string) => query.mock.calls.filter(([sql]) => String(sql).includes(marker));

beforeEach(() => {
  vi.clearAllMocks();
  findByEmail.mockResolvedValue({ id: 20, email: 'dan.lupu@example.ro' });
  sendPasswordResetEmail.mockResolvedValue(undefined);
});

describe('password reset tokens', () => {
  it('stores only the hash of the token it emails', async () => {
    query.mockResolvedValue({ rows: [{ full_name: 'Dan Lupu' }] });
    await new AuthService().requestPasswordReset('dan.lupu@example.ro');
    const emailed = sendPasswordResetEmail.mock.calls[0][1] as string;
    const stored = callsTo('INSERT INTO password_reset_tokens')[0][1][1];
    expect(emailed).toMatch(/^[a-f0-9]{64}$/);
    expect(stored).toBe(sha256(emailed));
    expect(stored).not.toBe(emailed);
  });

  it('consumes the token in one conditional update, looked up by its hash', async () => {
    query.mockResolvedValue({ rows: [{ user_id: 20, expires_at: new Date(Date.now() + 60_000) }] });
    await new AuthService().resetPassword('a'.repeat(64), 'NewPassw0rd');
    const [sql, params] = callsTo('UPDATE password_reset_tokens')[0];
    expect(sql).toMatch(/used = false/);
    expect(sql).toMatch(/RETURNING/);
    expect(params).toEqual([sha256('a'.repeat(64))]);
    expect(callsTo('SELECT user_id')).toHaveLength(0);
    expect(setPassword).toHaveBeenCalledWith(20, expect.any(String));
  });

  it('refuses a token that is unknown or already used, without changing the password', async () => {
    query.mockResolvedValue({ rows: [] });
    await expect(new AuthService().resetPassword('b'.repeat(64), 'NewPassw0rd')).rejects.toThrow();
    expect(setPassword).not.toHaveBeenCalled();
  });

  it('refuses an expired token', async () => {
    query.mockResolvedValue({ rows: [{ user_id: 20, expires_at: new Date(Date.now() - 60_000) }] });
    await expect(new AuthService().resetPassword('c'.repeat(64), 'NewPassw0rd')).rejects.toThrow('expirat');
    expect(setPassword).not.toHaveBeenCalled();
  });
});
