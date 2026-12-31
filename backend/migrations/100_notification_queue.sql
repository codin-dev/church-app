-- Delivery is at least once. A lease is reclaimed after a crashed worker.
CREATE TABLE notification_queue (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  channel text NOT NULL CHECK (channel IN ('email','push','sms')),
  payloads text[] NOT NULL,
  batch_key text UNIQUE,
  priority smallint NOT NULL DEFAULT 0,
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  expires_at timestamptz NOT NULL,
  failed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notification_queue_due ON notification_queue (priority DESC, available_at, id) WHERE failed_at IS NULL;
CREATE INDEX notification_queue_expiry ON notification_queue (expires_at);
CREATE TABLE notification_windows (
  event text PRIMARY KEY,
  closes_at timestamptz NOT NULL
);
