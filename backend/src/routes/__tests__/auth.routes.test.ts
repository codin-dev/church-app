import { AddressInfo } from 'net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const { login } = vi.hoisted(() => ({ login: vi.fn().mockResolvedValue({ accessToken: 't' }) }));

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));
vi.mock('../../services/AuthService', () => ({
  AuthService: class {
    login = login;
  },
}));
vi.mock('../../services/WebAuthnService', () => ({ WebAuthnService: class {} }));

import authRoutes from '../auth.routes';

const app = express();
app.use(express.json());
app.use('/api/v1/auth', authRoutes);

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

const post = (path: string, body: Record<string, unknown>) => fetch(`${baseUrl}/api/v1/auth${path}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

describe('auth routes', () => {
  beforeAll(() => {
    server = app.listen(0);
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));

  // An anonymous caller must never create an account bound to a member: accounts come from the account claim or an admin
  it('has no public registration route', async () => {
    const response = await post('/register', {
      email: 'someone@example.com',
      password: 'Passw0rd1',
      memberId: 4,
      gdprConsent: { consentGiven: true, privacyPolicyVersion: '1', termsVersion: '1' },
    });
    expect(response.status).toBe(404);
  });

  it('still serves login', async () => {
    const response = await post('/login', { email: 'someone@example.com', password: 'x' });
    expect(response.status).toBe(200);
    expect(login).toHaveBeenCalled();
  });
});
