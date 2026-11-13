import { beforeEach, describe, expect, it, vi } from 'vitest';

const { poolQuery, verifyRegistrationResponse, verifyAuthenticationResponse } = vi.hoisted(() => ({
  poolQuery: vi.fn(),
  verifyRegistrationResponse: vi.fn(),
  verifyAuthenticationResponse: vi.fn(),
}));

vi.mock('../../config/database', () => ({ pool: { query: poolQuery } }));
vi.mock('@simplewebauthn/server', () => ({
  generateRegistrationOptions: vi.fn(),
  generateAuthenticationOptions: vi.fn(),
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
}));

import { WebAuthnService } from '../WebAuthnService';

// v13: credential.id is already a base64url string. Contains '-' and '_' to catch re-encoding.
const CREDENTIAL_ID = 'AbC-_9xYz0123456789A'; // canonical base64url (15 bytes)
const futureDate = () => new Date(Date.now() + 60_000);

describe('WebAuthnService credential id handling (@simplewebauthn v13)', () => {
  let service: WebAuthnService;
  const stored: { credentialId?: string } = {};

  beforeEach(() => {
    vi.clearAllMocks();
    stored.credentialId = undefined;
    service = new WebAuthnService();

    poolQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (sql.includes("LIKE 'webauthn_%'")) {
        return {
          rows: [
            { setting_key: 'webauthn_enabled', setting_value: 'true' },
            { setting_key: 'webauthn_require_user_verification', setting_value: 'preferred' },
          ],
        };
      }
      if (sql.includes('UPDATE webauthn_challenges') && sql.includes('RETURNING challenge')) {
        return { rows: [{ challenge: 'chal' }] };
      }
      if (sql.includes('FROM webauthn_challenges')) {
        return {
          rows: [{ id: 1, challenge: 'chal', expires_at: futureDate(), used: false }],
        };
      }
      if (sql.includes('INSERT INTO webauthn_credentials')) {
        stored.credentialId = params[1] as string;
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('FROM webauthn_credentials') && sql.includes('WHERE credential_id')) {
        return stored.credentialId && params[0] === stored.credentialId
          ? {
              rows: [
                {
                  id: 7,
                  user_id: 42,
                  credential_id: stored.credentialId,
                  public_key: Buffer.from([1, 2, 3]),
                  counter: '0',
                  transports: ['internal'],
                },
              ],
            }
          : { rows: [] };
      }
      return { rows: [], rowCount: 1 };
    });
  });

  it('stores registrationInfo.credential.id unchanged and returns it', async () => {
    verifyRegistrationResponse.mockResolvedValue({
      verified: true,
      registrationInfo: {
        credential: { id: CREDENTIAL_ID, publicKey: new Uint8Array([1, 2, 3]), counter: 0 },
        aaguid: 'aaguid',
        credentialBackedUp: false,
        credentialDeviceType: 'singleDevice',
      },
    });

    const result = await service.verifyRegistration(42, { response: {} } as never, 'Telefon');

    const insert = poolQuery.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO webauthn_credentials')
    );
    expect(insert).toBeDefined();
    expect(insert![1][1]).toBe(CREDENTIAL_ID);
    expect(result.credentialId).toBe(CREDENTIAL_ID);
  });

  it('a credential registered then used for login is found by response.id as-is', async () => {
    verifyRegistrationResponse.mockResolvedValue({
      verified: true,
      registrationInfo: {
        credential: { id: CREDENTIAL_ID, publicKey: new Uint8Array([1, 2, 3]), counter: 0 },
        aaguid: 'aaguid',
        credentialBackedUp: false,
        credentialDeviceType: 'singleDevice',
      },
    });
    verifyAuthenticationResponse.mockResolvedValue({
      verified: true,
      authenticationInfo: { newCounter: 1 },
    });

    await service.verifyRegistration(42, { response: {} } as never);
    const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: 'chal' })).toString('base64url');
    const login = await service.verifyAuthentication({ id: CREDENTIAL_ID, response: { clientDataJSON } } as never);

    const lookup = poolQuery.mock.calls.find(
      ([sql]) =>
        String(sql).includes('FROM webauthn_credentials') &&
        String(sql).includes('WHERE credential_id')
    );
    expect(lookup![1]).toEqual([CREDENTIAL_ID]);
    expect(login).toEqual({ verified: true, userId: 42, credentialId: CREDENTIAL_ID });
    expect(verifyAuthenticationResponse.mock.calls[0][0].credential.id).toBe(CREDENTIAL_ID);
  });
});
