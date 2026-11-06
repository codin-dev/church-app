-- Add service_label to member_unavailabilities for per-service unavailability
ALTER TABLE member_unavailabilities ADD COLUMN IF NOT EXISTS service_label VARCHAR(100) DEFAULT NULL;

-- Drop old unique constraint and create new one including service_label
ALTER TABLE member_unavailabilities DROP CONSTRAINT IF EXISTS member_unavailabilities_member_id_unavailable_date_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_member_unavail_date_service
  ON member_unavailabilities (member_id, unavailable_date, COALESCE(service_label, ''));
