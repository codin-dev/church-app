-- Add certificate counter to church_settings
INSERT INTO church_settings (setting_key, setting_value, updated_at)
VALUES ('certificate_counter', '0', CURRENT_TIMESTAMP)
ON CONFLICT (setting_key) DO NOTHING;
