import type { Adapter, AdapterPayload } from 'oidc-provider';
import { pool } from '../config/database';
import { OidcClientRepository } from './OidcClientRepository';

const clients = new OidcClientRepository();

const NOT_EXPIRED = `(expires_at IS NULL OR expires_at > now())`;

/** oidc-provider adapter that keeps its state in PostgreSQL (`oidc_payloads`, `oidc_clients`) */
export class PgAdapter implements Adapter {
  constructor(private readonly model: string) {}

  async upsert(id: string, payload: AdapterPayload, expiresIn?: number): Promise<void> {
    if (this.model === 'Client') throw new Error('OIDC clients are written only by enrollment');
    await pool.query(
      `INSERT INTO oidc_payloads (id, model, payload, account_id, grant_id, uid, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7::int IS NULL THEN NULL ELSE now() + $7::int * interval '1 second' END)
       ON CONFLICT (model, id) DO UPDATE SET
         payload = EXCLUDED.payload, account_id = EXCLUDED.account_id, grant_id = EXCLUDED.grant_id,
         uid = EXCLUDED.uid, expires_at = EXCLUDED.expires_at`,
      [id, this.model, JSON.stringify(payload), payload.accountId ?? null, payload.grantId ?? null,
        payload.uid ?? null, expiresIn ?? null]);
  }

  async find(id: string): Promise<AdapterPayload | undefined> {
    if (this.model === 'Client') return this.findClient(id);
    return this.findOne(`id = $2`, id);
  }

  async findByUid(uid: string): Promise<AdapterPayload | undefined> {
    return this.findOne(`uid = $2`, uid);
  }

  async findByUserCode(userCode: string): Promise<AdapterPayload | undefined> {
    return this.findOne(`payload->>'userCode' = $2`, userCode);
  }

  async consume(id: string): Promise<void> {
    await pool.query(`UPDATE oidc_payloads SET consumed_at = now() WHERE model = $1 AND id = $2`, [this.model, id]);
  }

  async destroy(id: string): Promise<void> {
    await pool.query(`DELETE FROM oidc_payloads WHERE model = $1 AND id = $2`, [this.model, id]);
  }

  async revokeByGrantId(grantId: string): Promise<void> {
    await pool.query(`DELETE FROM oidc_payloads WHERE grant_id = $1`, [grantId]);
  }

  // `where` is a fixed fragment chosen in this file; the value is always a bound parameter
  private async findOne(where: string, value: string): Promise<AdapterPayload | undefined> {
    const { rows } = await pool.query(
      `SELECT payload, EXTRACT(EPOCH FROM consumed_at)::bigint AS consumed
         FROM oidc_payloads WHERE model = $1 AND ${where} AND ${NOT_EXPIRED}`,
      [this.model, value]);
    const row = rows[0];
    if (!row) return undefined;
    return row.consumed === null ? row.payload : { ...row.payload, consumed: Number(row.consumed) };
  }

  private async findClient(id: string): Promise<AdapterPayload | undefined> {
    const client = await clients.findActive();
    if (!client || client.clientId !== id) return undefined;
    return {
      client_id: client.clientId,
      client_secret: client.clientSecret,
      redirect_uris: client.redirectUris,
      post_logout_redirect_uris: client.postLogoutRedirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'client_secret_basic',
    };
  }
}

/**
 * Ends every session, grant and token of one user, and the interactions still waiting for them. A pending
 * interaction has no account column: the account sits in its payload (the session it started from, or the login
 * result already submitted).
 */
export async function revokeOidcForAccount(userId: number): Promise<void> {
  const account = String(userId);
  await pool.query(
    `DELETE FROM oidc_payloads
      WHERE account_id = $1
         OR (model = 'Session' AND payload->>'accountId' = $1)
         OR (model = 'Interaction' AND (payload->'session'->>'accountId' = $1 OR payload->'result'->'login'->>'accountId' = $1))`,
    [account]);
}

/** Ends every grant and token issued to one client */
export async function revokeOidcForClient(clientId: string): Promise<void> {
  await pool.query(`DELETE FROM oidc_payloads WHERE payload->>'clientId' = $1`, [clientId]);
}

/** Deletes expired rows; returns how many */
export async function purgeExpiredOidcPayloads(): Promise<number> {
  const result = await pool.query(`DELETE FROM oidc_payloads WHERE expires_at IS NOT NULL AND expires_at <= now()`);
  return result.rowCount ?? 0;
}
