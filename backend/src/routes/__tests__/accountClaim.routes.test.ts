import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { checkEligibility, createAccount, poolQuery } = vi.hoisted(() => ({
  checkEligibility: vi.fn().mockResolvedValue({ name: 'Ana Popescu', needsEmail: false }),
  createAccount: vi.fn(),
  poolQuery: vi.fn(),
}));

vi.mock('../../config/database', () => ({
  pool: { query: poolQuery },
}));

vi.mock('../../services/AccountClaimService', () => ({
  AccountClaimService: class {
    checkClaimEligibility = checkEligibility;
    createAccountFromVerifiedContact = createAccount;
  },
}));

import accountClaimRoutes from '../accountClaim.routes';

const app = express();
app.use(express.json());
app.use('/api/v1/account-claim', accountClaimRoutes);
app.use((
  error: { statusCode?: number; message: string },
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

const post = async (path: string, body: Record<string, unknown>) => {
  const response = await fetch(`${baseUrl}/api/v1/account-claim${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { response, body: await response.json() };
};

describe('account claim routes', () => {
  beforeAll(async () => {
    server = app.listen(0);
    await new Promise<void>(resolve => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    poolQuery.mockResolvedValue({
      rows: [{ request_count: 1, window_started_at: new Date() }],
    });
    checkEligibility.mockResolvedValue({ name: 'Ana Popescu', needsEmail: false });
    createAccount.mockResolvedValue({ email: 'ana@example.ro' });
  });

  it('exposes the eligibility endpoint under the API account-claim path', async () => {
    const result = await post('/eligibility', { verificationToken: 'a'.repeat(64) });

    expect(result.response.status).toBe(200);
    expect(result.body).toMatchObject({ success: true, data: { eligible: true } });
    expect(checkEligibility).toHaveBeenCalledWith('a'.repeat(64));
  });

  it('keeps the account creation endpoint mounted under the API account-claim path', async () => {
    const result = await post('/create', {
      verificationToken: 'a'.repeat(64),
      password: 'parola-sigura',
      gdprConsent: {
        consentGiven: true,
        privacyPolicyVersion: '2026-01',
        termsVersion: '2026-01',
      },
    });

    expect(result.response.status).toBe(201);
    expect(result.body).toMatchObject({ success: true, data: { email: 'ana@example.ro' } });
    expect(createAccount).toHaveBeenCalledOnce();
  });
});
