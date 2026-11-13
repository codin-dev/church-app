import type { Client } from 'pg';
import { randomBytes } from 'crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));
// A signature is valid only for the challenge the browser signed (the one inside clientDataJSON)
vi.mock('@simplewebauthn/server', () => ({
  generateRegistrationOptions: vi.fn(),
  verifyRegistrationResponse: vi.fn(),
  generateAuthenticationOptions: vi.fn(async () => ({ challenge: randomBytes(16).toString('base64url') })),
  verifyAuthenticationResponse: vi.fn(async ({ response, expectedChallenge }: { response: { response: { clientDataJSON: string } }; expectedChallenge: string }) => {
    const signed = JSON.parse(Buffer.from(response.response.clientDataJSON, 'base64url').toString()).challenge;
    return { verified: signed === expectedChallenge, authenticationInfo: { newCounter: 1 } };
  }),
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { WebAuthnService } from '../WebAuthnService';

const pg = new ThrowawayPostgres();
let db: Client;
const CREDENTIAL_ID = 'AbC-_9xYz0123456789A';

/** What a browser sends back after signing `challenge` with the stored passkey */
const signed = (challenge: string) => ({
  id: CREDENTIAL_ID,
  rawId: CREDENTIAL_ID,
  type: 'public-key',
  response: { clientDataJSON: Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge })).toString('base64url') },
}) as never;

describe.skipIf(!binDir)('passkey sign-in challenges', () => {
  beforeAll(async () => {
    await pg.start('999');
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('webauthn_enabled', 'true')
                    ON CONFLICT (setting_key) DO UPDATE SET setting_value = 'true'`);
    const user = (await db.query(`INSERT INTO users (email, password, is_active) VALUES ('ion@example.test', 'x', true) RETURNING id`)).rows[0].id;
    await db.query(
      `INSERT INTO webauthn_credentials (user_id, credential_id, public_key, counter, device_name)
       VALUES ($1, $2, '\\x010203', 0, 'Telefon')`, [user, CREDENTIAL_ID]);
  }, 180000);
  afterAll(async () => { await pg.stop(); });

  // The latest challenge of anyone was used, so a second person starting a sign-in broke the first one's
  it('each sign-in is checked against its own challenge, even when another one started later', async () => {
    const service = new WebAuthnService();
    const first = await service.generateAuthenticationOptions(undefined, false);
    await service.generateAuthenticationOptions(undefined, false);

    await expect(service.verifyAuthentication(signed(first.challenge))).resolves.toMatchObject({ verified: true });
  });

  it('a challenge works once', async () => {
    const service = new WebAuthnService();
    const options = await service.generateAuthenticationOptions(undefined, false);
    await service.verifyAuthentication(signed(options.challenge));

    await expect(service.verifyAuthentication(signed(options.challenge))).rejects.toThrow();
  });

  it('refuses a challenge the server never issued', async () => {
    await expect(new WebAuthnService().verifyAuthentication(signed('made-up-challenge'))).rejects.toThrow();
  });
});
