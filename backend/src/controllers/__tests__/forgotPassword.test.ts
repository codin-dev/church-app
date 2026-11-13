import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

const { requestPasswordReset } = vi.hoisted(() => ({ requestPasswordReset: vi.fn() }));

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));
vi.mock('../../services/AuthService', () => ({ AuthService: class { requestPasswordReset = requestPasswordReset; } }));
vi.mock('../../services/WebAuthnService', () => ({ WebAuthnService: class {} }));

import { AuthController } from '../AuthController';

describe('forgot password', () => {
  // A reset for a real account takes as long as the mail server, an unknown address answered at once:
  // the answer must not wait for the email, nor fail when it cannot be sent
  it('answers at once and the same way, without waiting for the email', async () => {
    requestPasswordReset.mockReturnValue(new Promise(() => undefined));
    const json = vi.fn();
    const res = { json } as unknown as Response;
    new AuthController().requestPasswordReset({ body: { email: 'x@example.ro' } } as Request, res, vi.fn());
    await vi.waitFor(() => expect(json).toHaveBeenCalledWith(expect.objectContaining({ success: true })));
    expect(requestPasswordReset).toHaveBeenCalledWith('x@example.ro');
  });

  it('still answers success when sending fails', async () => {
    requestPasswordReset.mockRejectedValue(new Error('Eroare la trimiterea email-ului de resetare'));
    const json = vi.fn();
    const next = vi.fn();
    new AuthController().requestPasswordReset({ body: { email: 'x@example.ro' } } as Request, { json } as unknown as Response, next);
    await vi.waitFor(() => expect(json).toHaveBeenCalledWith(expect.objectContaining({ success: true })));
    expect(next).not.toHaveBeenCalled();
  });
});
