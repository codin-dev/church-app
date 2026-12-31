import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query, findByEmail, sendPasswordResetEmail } = vi.hoisted(() => ({
  query: vi.fn(), findByEmail: vi.fn(), sendPasswordResetEmail: vi.fn(),
}));
vi.mock('../../config/database', () => ({ pool: { query, connect: async () => ({ query, release: vi.fn() }) } }));
vi.mock('../../repositories/UserRepository', () => ({
  UserRepository: vi.fn(function UserRepository() { return { findByEmail }; }),
}));
vi.mock('../EmailService', () => ({
  EmailService: vi.fn(function EmailService() { return { sendPasswordResetEmail }; }),
}));

import { AuthService } from '../AuthService';

const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  vi.clearAllMocks();
  findByEmail.mockResolvedValue({ id: 20, email: 'dan.lupu@example.ro' });
  query.mockImplementation(async (sql: string) =>
    (sql.includes('full_name') ? { rows: [{ full_name: 'Dan Lupu' }] } : { rows: [] }));
  sendPasswordResetEmail.mockResolvedValue(undefined);
});

const storedExpiry = () => {
  const insert = query.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO password_reset_tokens'))!;
  return (insert[1][2] as Date).getTime() - Date.now();
};

describe('requestPasswordReset', () => {
  it('keeps the one-hour link for a normal reset', async () => {
    await new AuthService().requestPasswordReset('dan.lupu@example.ro');
    expect(storedExpiry()).toBeLessThanOrEqual(HOUR);
    expect(sendPasswordResetEmail).toHaveBeenCalledWith('dan.lupu@example.ro', expect.any(String), 'Dan Lupu', { invitation: false, validForHours: 1 });
  });

  it('gives an invitation a link valid for 7 days and says it is an invitation', async () => {
    await new AuthService().requestPasswordReset('dan.lupu@example.ro', { invitation: true });
    expect(storedExpiry()).toBeGreaterThan(6 * 24 * HOUR);
    expect(sendPasswordResetEmail).toHaveBeenCalledWith('dan.lupu@example.ro', expect.any(String), 'Dan Lupu', { invitation: true, validForHours: 168 });
  });

  it('greets an account without a member record by its display name', async () => {
    await new AuthService().requestPasswordReset('dan.lupu@example.ro', { invitation: true });
    const nameQuery = query.mock.calls.find(([sql]) => String(sql).includes('full_name'))![0];
    expect(nameQuery).toContain('display_name');
  });
});
