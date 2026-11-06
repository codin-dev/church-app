-- Migration 033: SMS Settings Table with JSONB Config
-- Creates table for storing SMS provider configurations (Twilio, SMSO, Console)
-- Uses JSONB for flexible provider-specific settings

-- Create sms_settings table
CREATE TABLE IF NOT EXISTS sms_settings (
  id SERIAL PRIMARY KEY,
  provider VARCHAR(50) NOT NULL UNIQUE, -- 'console', 'twilio', 'smso'
  is_active BOOLEAN DEFAULT false,
  config JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,

  -- Constraint: provider must be one of the supported types
  CONSTRAINT valid_provider CHECK (provider IN ('console', 'twilio', 'smso'))
);

-- Index for quick lookup of active provider
CREATE UNIQUE INDEX IF NOT EXISTS idx_sms_settings_only_one_active
  ON sms_settings (is_active)
  WHERE is_active = true;

-- Index on provider for lookups
CREATE INDEX IF NOT EXISTS idx_sms_settings_provider
  ON sms_settings(provider);

-- Trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_sms_settings_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_sms_settings_timestamp
  BEFORE UPDATE ON sms_settings
  FOR EACH ROW
  EXECUTE FUNCTION update_sms_settings_timestamp();

-- Seed data: Insert console provider as default (active)
INSERT INTO sms_settings (provider, is_active, config)
VALUES ('console', true, '{}')
ON CONFLICT (provider) DO NOTHING;

-- Seed data: Insert Twilio provider (inactive) - will be configured via UI
INSERT INTO sms_settings (provider, is_active, config)
VALUES ('twilio', false, '{
  "accountSid": "",
  "authToken": "",
  "phoneNumber": ""
}')
ON CONFLICT (provider) DO NOTHING;

-- Seed data: Insert SMSO provider (inactive) - will be configured via UI
INSERT INTO sms_settings (provider, is_active, config)
VALUES ('smso', false, '{
  "apiKey": "",
  "senderId": ""
}')
ON CONFLICT (provider) DO NOTHING;

-- Comment on table and columns for documentation
COMMENT ON TABLE sms_settings IS 'SMS provider configurations with JSONB for flexible per-provider settings';
COMMENT ON COLUMN sms_settings.provider IS 'SMS provider type: console (dev), twilio, or smso';
COMMENT ON COLUMN sms_settings.is_active IS 'Only one provider can be active at a time (enforced by unique index)';
COMMENT ON COLUMN sms_settings.config IS 'Provider-specific configuration as JSONB (API keys, credentials, etc.)';
