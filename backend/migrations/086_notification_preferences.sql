-- How each account wants to hear from the app, and what schedule messages were already sent.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS notify_email BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notify_push BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notify_sms BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notification_prompt_answered_at TIMESTAMPTZ NULL;

-- One row per date a member was told about; a later send compares against it and sends only differences.
CREATE TABLE IF NOT EXISTS schedule_notification_log (
  schedule_kind VARCHAR(10) NOT NULL CHECK (schedule_kind IN ('preaching', 'singing')),
  schedule_id INTEGER NOT NULL,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  slot_date DATE NOT NULL,
  service_label VARCHAR(100) NOT NULL,
  -- Stable id of the role ('rt:<role type id>' or 'g:<group id>'): renaming a role or group is not a change
  role_key VARCHAR(30) NOT NULL,
  -- The name as it was told, for the "no longer scheduled" message
  role VARCHAR(150) NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (schedule_kind, schedule_id, member_id, slot_date, service_label, role_key)
);
