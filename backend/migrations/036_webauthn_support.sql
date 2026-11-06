-- WebAuthn Support Migration
-- Adds tables for passkey authentication (WebAuthn Level 2)

-- Table for WebAuthn credentials (passkeys)
CREATE TABLE webauthn_credentials (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  -- Credential data
  credential_id TEXT UNIQUE NOT NULL,            -- Base64URL encoded credential ID
  public_key BYTEA NOT NULL,                     -- Raw public key bytes (COSE format)
  counter BIGINT NOT NULL DEFAULT 0,             -- Signature counter for anti-cloning detection

  -- Transport methods
  transports TEXT[],                             -- ['usb', 'nfc', 'ble', 'internal', 'hybrid']

  -- User-friendly metadata
  device_name VARCHAR(255),                      -- User-defined name: "iPhone 14 Pro", "MacBook Air"
  last_used_at TIMESTAMP,                        -- Track last authentication

  -- Authenticator metadata
  aaguid TEXT,                                   -- Authenticator Attestation GUID (device model identifier)
  backup_eligible BOOLEAN DEFAULT false,         -- Can this credential be backed up/synced? (multi-device)
  backup_state BOOLEAN DEFAULT false,            -- Is this credential currently synced to cloud?

  -- Attestation data (optional, for compliance/audit)
  attestation_format VARCHAR(50),                -- 'none', 'packed', 'fido-u2f', 'apple', 'android-safetynet'
  attestation_object BYTEA,                      -- Full attestation object (if stored)

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_webauthn_user_id ON webauthn_credentials(user_id);
CREATE INDEX idx_webauthn_credential_id ON webauthn_credentials(credential_id);
CREATE INDEX idx_webauthn_last_used ON webauthn_credentials(last_used_at);

-- Table for WebAuthn challenges (temporary, 5 minute TTL)
CREATE TABLE webauthn_challenges (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,  -- NULL for authentication (user not known yet)
  challenge TEXT NOT NULL,                       -- Base64URL encoded random challenge (32+ bytes)
  type VARCHAR(20) NOT NULL CHECK (type IN ('registration', 'authentication')),
  expires_at TIMESTAMP NOT NULL,                 -- Challenge valid for 5 minutes
  used BOOLEAN DEFAULT false,                    -- Prevent challenge reuse
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_webauthn_challenges_user_id ON webauthn_challenges(user_id);
CREATE INDEX idx_webauthn_challenges_expires_at ON webauthn_challenges(expires_at);
CREATE INDEX idx_webauthn_challenges_used ON webauthn_challenges(used);

-- Add church settings for WebAuthn configuration
INSERT INTO church_settings (setting_key, setting_value, updated_at)
VALUES
  -- Master toggle
  ('webauthn_enabled', 'true', CURRENT_TIMESTAMP),

  -- Authenticator types
  ('webauthn_platform_authenticators', 'true', CURRENT_TIMESTAMP),      -- Touch ID, Face ID, Windows Hello
  ('webauthn_hybrid_authenticators', 'true', CURRENT_TIMESTAMP),        -- QR code + phone (cross-device)

  -- UI features
  ('webauthn_conditional_ui', 'true', CURRENT_TIMESTAMP),               -- Autofill passkeys in login input
  ('webauthn_first_login_prompt', 'true', CURRENT_TIMESTAMP),           -- Show enrollment modal after first password login

  -- Security settings
  ('webauthn_require_user_verification', 'preferred', CURRENT_TIMESTAMP) -- 'required', 'preferred', 'discouraged'
ON CONFLICT (setting_key) DO NOTHING;

-- Cleanup function for expired challenges (run via cron or scheduled task)
-- Can be called manually: SELECT cleanup_expired_webauthn_challenges();
CREATE OR REPLACE FUNCTION cleanup_expired_webauthn_challenges()
RETURNS INTEGER AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM webauthn_challenges
  WHERE expires_at < CURRENT_TIMESTAMP;

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;
