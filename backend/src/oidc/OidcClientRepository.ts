import { pool } from '../config/database';
import { decryptEmailPassword, encryptEmailPassword } from '../services/EmailSettingsService';

export interface OidcClientRow {
  clientId: string;
  /** The plain secret (decrypted on read) */
  clientSecret: string;
  redirectUris: string[];
  postLogoutRedirectUris: string[];
  hubUrl: string;
  hubName: string;
  createdBy: number | null;
  createdAt: Date;
}

export interface NewOidcClient {
  clientId: string;
  clientSecret: string;
  redirectUris: string[];
  postLogoutRedirectUris: string[];
  hubUrl: string;
  hubName: string;
  createdBy: number | null;
}

export class OidcClientRepository {
  async findActive(): Promise<OidcClientRow | null> {
    const { rows } = await pool.query(
      `SELECT client_id, client_secret_enc, redirect_uris, post_logout_redirect_uris, hub_url, hub_name,
              created_by, created_at
         FROM oidc_clients WHERE disabled_at IS NULL LIMIT 1`);
    const row = rows[0];
    if (!row) return null;
    return {
      clientId: row.client_id,
      clientSecret: decryptEmailPassword(row.client_secret_enc),
      redirectUris: row.redirect_uris,
      postLogoutRedirectUris: row.post_logout_redirect_uris,
      hubUrl: row.hub_url,
      hubName: row.hub_name,
      createdBy: row.created_by,
      createdAt: row.created_at,
    };
  }

  async insert(row: NewOidcClient): Promise<void> {
    await pool.query(
      `INSERT INTO oidc_clients (client_id, client_secret_enc, redirect_uris, post_logout_redirect_uris,
                                 hub_url, hub_name, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [row.clientId, encryptEmailPassword(row.clientSecret), row.redirectUris, row.postLogoutRedirectUris,
        row.hubUrl, row.hubName, row.createdBy]);
  }

  async updateHubName(clientId: string, hubName: string): Promise<void> {
    await pool.query(`UPDATE oidc_clients SET hub_name = $2 WHERE client_id = $1`, [clientId, hubName]);
  }

  /** Removes a client row entirely; used when connecting a hub fails after the row was stored */
  async deleteById(clientId: string): Promise<void> {
    await pool.query(`DELETE FROM oidc_clients WHERE client_id = $1`, [clientId]);
  }

  /** Disables the active client; returns its id, or null when there was none */
  async disableActive(): Promise<string | null> {
    const { rows } = await pool.query(
      `UPDATE oidc_clients SET disabled_at = now() WHERE disabled_at IS NULL RETURNING client_id`);
    return rows[0]?.client_id ?? null;
  }

  async hasActive(): Promise<boolean> {
    const { rows } = await pool.query(`SELECT 1 FROM oidc_clients WHERE disabled_at IS NULL LIMIT 1`);
    return rows.length > 0;
  }
}
