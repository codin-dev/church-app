-- Stop all old workers before applying this migration. An outstanding lease may have sent.
ALTER TABLE notification_queue
  ADD COLUMN dispatch_started_at timestamptz,
  ADD COLUMN lease_token uuid,
  ADD COLUMN verification_id uuid UNIQUE;
UPDATE notification_queue SET dispatch_started_at = created_at, lease_token = gen_random_uuid()
 WHERE lease_until IS NOT NULL AND failed_at IS NULL;
UPDATE notification_queue SET lease_token = gen_random_uuid() WHERE failed_at IS NOT NULL;
CREATE INDEX notification_queue_review ON notification_queue (dispatch_started_at)
 WHERE dispatch_started_at IS NOT NULL;
