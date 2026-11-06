-- A member request keeps the list of commitments that was shown when it was sent, so the signed form
-- prints the same text whatever the church's settings say later (they are editable in Settings).
-- Requests sent before this migration are filled from the list in the settings now: on an upgraded install
-- that is the list the form has always shown (migration 080 stores it), so old forms print identically.
-- A request that never accepted commitments, or a database without the setting, stays NULL.
ALTER TABLE registration_requests ADD COLUMN IF NOT EXISTS commitments_text JSONB;

UPDATE registration_requests r
SET commitments_text = s.setting_value::jsonb
FROM church_settings s
WHERE s.setting_key = 'membership_commitments'
  AND r.commitments_accepted_at IS NOT NULL
  AND r.commitments_text IS NULL
  AND jsonb_typeof(CASE WHEN s.setting_value ~ '^\s*\[' THEN s.setting_value::jsonb END) = 'array';

COMMENT ON COLUMN registration_requests.commitments_text IS 'The commitments listed on the form when the request was sent (JSON list of texts)';
