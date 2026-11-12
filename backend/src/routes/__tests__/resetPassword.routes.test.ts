import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const { resetPassword } = vi.hoisted(() => ({ resetPassword: vi.fn().mockResolvedValue(undefined) }));

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));
vi.mock('../../services/AuthService', () => ({
  AuthService: class {
    resetPassword = resetPassword;
  },
}));
vi.mock('../../services/WebAuthnService', () => ({ WebAuthnService: class {} }));

import authRoutes from '../auth.routes';

const app = express();
app.use(express.json());
app.use('/api/v1/auth', authRoutes);
app.use((error: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

const reset = (token: unknown) => fetch(`${baseUrl}/api/v1/auth/reset-password`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ token, newPassword: 'NewPassw0rd' }),
});

describe('POST /auth/reset-password', () => {
  beforeAll(() => {
    server = app.listen(0);
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));

  it('passes a text token to the service', async () => {
    expect((await reset('a'.repeat(64))).status).toBe(200);
    expect(resetPassword).toHaveBeenCalledWith('a'.repeat(64), 'NewPassw0rd');
  });

  it('refuses a token that is not text before it reaches the service', async () => {
    resetPassword.mockClear();
    for (const token of [['a'], { a: 1 }, 42]) {
      expect((await reset(token)).status).toBe(400);
    }
    expect(resetPassword).not.toHaveBeenCalled();
  });
});
