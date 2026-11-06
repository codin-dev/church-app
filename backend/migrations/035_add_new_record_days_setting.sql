-- Add new_record_days settings to church_settings
-- These settings control how many days a record is considered "new" in different lists

-- Members: considered new for 30 days
INSERT INTO church_settings (setting_key, setting_value, updated_at)
VALUES ('new_record_days_members', '30', CURRENT_TIMESTAMP)
ON CONFLICT (setting_key) DO NOTHING;

-- Inventory: considered new for 14 days
INSERT INTO church_settings (setting_key, setting_value, updated_at)
VALUES ('new_record_days_inventory', '14', CURRENT_TIMESTAMP)
ON CONFLICT (setting_key) DO NOTHING;

-- Songs: considered new for 7 days
INSERT INTO church_settings (setting_key, setting_value, updated_at)
VALUES ('new_record_days_songs', '7', CURRENT_TIMESTAMP)
ON CONFLICT (setting_key) DO NOTHING;

-- Add comment for documentation
COMMENT ON TABLE church_settings IS 'Church configuration settings stored as key-value pairs';
