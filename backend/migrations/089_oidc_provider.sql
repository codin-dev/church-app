-- OpenID Connect provider: state kept by oidc-provider and the one connected songs hub

CREATE TABLE IF NOT EXISTS oidc_payloads (
  id          TEXT NOT NULL,
  model       TEXT NOT NULL,
  payload     JSONB NOT NULL,
  account_id  TEXT,
  grant_id    TEXT,
  uid         TEXT,
  expires_at  TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ,
  PRIMARY KEY (model, id)
);
CREATE INDEX IF NOT EXISTS idx_oidc_payloads_grant_id   ON oidc_payloads (grant_id);
CREATE INDEX IF NOT EXISTS idx_oidc_payloads_uid        ON oidc_payloads (uid);
CREATE INDEX IF NOT EXISTS idx_oidc_payloads_account_id ON oidc_payloads (account_id);
CREATE INDEX IF NOT EXISTS idx_oidc_payloads_expires_at ON oidc_payloads (expires_at);

CREATE TABLE IF NOT EXISTS oidc_clients (
  client_id                  TEXT PRIMARY KEY,
  client_secret_enc          TEXT NOT NULL,
  redirect_uris              TEXT[] NOT NULL,
  post_logout_redirect_uris  TEXT[] NOT NULL DEFAULT '{}',
  hub_url                    TEXT NOT NULL,
  hub_name                   TEXT NOT NULL,
  created_by                 INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  disabled_at                TIMESTAMPTZ
);
-- At most one active (not disabled) hub at a time
CREATE UNIQUE INDEX IF NOT EXISTS idx_oidc_clients_one_active
  ON oidc_clients ((true)) WHERE disabled_at IS NULL;
