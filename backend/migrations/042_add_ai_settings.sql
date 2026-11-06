-- Migration: Add AI provider settings
-- Stored in church_settings for multi-LLM support

INSERT INTO church_settings (setting_key, setting_value, updated_at) VALUES
  ('ai_provider', 'anthropic', CURRENT_TIMESTAMP),
  ('ai_model', 'claude-sonnet-4-5-20250514', CURRENT_TIMESTAMP),
  ('ai_api_key', '', CURRENT_TIMESTAMP)
ON CONFLICT (setting_key) DO NOTHING;
