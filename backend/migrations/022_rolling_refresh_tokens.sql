-- Migration 022: Rolling Refresh Tokens
-- Description: Add refresh_tokens table for secure token rotation and breach detection
-- Author: System
-- Date: 2025-10-15

-- Create refresh_tokens table to store active refresh tokens
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(255) NOT NULL UNIQUE, -- SHA-256 hash of the token
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  used_at TIMESTAMP NULL, -- When the token was used for refresh
  replaced_by_token_id INTEGER NULL REFERENCES refresh_tokens(id) ON DELETE SET NULL, -- Points to the new token that replaced this one
  revoked_at TIMESTAMP NULL, -- When the token was revoked (breach detection)
  ip_address VARCHAR(45) NULL, -- IPv4 or IPv6
  user_agent TEXT NULL,

  -- Indexes for performance
  CONSTRAINT refresh_tokens_token_hash_key UNIQUE (token_hash)
);

-- Index for finding active tokens by user
CREATE INDEX idx_refresh_tokens_user_id ON refresh_tokens(user_id);

-- Index for finding expired tokens (for cleanup)
CREATE INDEX idx_refresh_tokens_expires_at ON refresh_tokens(expires_at);

-- Index for finding revoked tokens
CREATE INDEX idx_refresh_tokens_revoked_at ON refresh_tokens(revoked_at);

-- Comments
COMMENT ON TABLE refresh_tokens IS 'Stores active refresh tokens for rolling token rotation and breach detection';
COMMENT ON COLUMN refresh_tokens.token_hash IS 'SHA-256 hash of the refresh token (never store plain tokens)';
COMMENT ON COLUMN refresh_tokens.used_at IS 'Timestamp when token was used to generate a new access token';
COMMENT ON COLUMN refresh_tokens.replaced_by_token_id IS 'Points to the new token that replaced this one after rotation';
COMMENT ON COLUMN refresh_tokens.revoked_at IS 'Timestamp when token was revoked due to breach detection or manual revocation';

-- Cleanup function to remove expired tokens (run periodically)
-- Can be called manually or via cron job
CREATE OR REPLACE FUNCTION cleanup_expired_refresh_tokens()
RETURNS INTEGER AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  -- Delete tokens that expired more than 7 days ago
  DELETE FROM refresh_tokens
  WHERE expires_at < NOW() - INTERVAL '7 days'
  AND used_at IS NOT NULL; -- Only delete tokens that were already used

  GET DIAGNOSTICS deleted_count = ROW_COUNT;

  RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION cleanup_expired_refresh_tokens() IS 'Removes expired refresh tokens older than 7 days. Returns number of deleted tokens.';
