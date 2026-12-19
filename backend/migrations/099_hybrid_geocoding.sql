ALTER TABLE member_locations ADD COLUMN geocoding_source text NOT NULL DEFAULT 'local'
  CHECK (geocoding_source IN ('local', 'tomtom', 'geoapify'));

CREATE TABLE geocoding_batches (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  requested_by integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sources text[] NOT NULL CHECK (sources <@ ARRAY['tomtom', 'geoapify']::text[]),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days'
);

ALTER TABLE geocoding_jobs
  ADD COLUMN batch_id bigint REFERENCES geocoding_batches(id) ON DELETE CASCADE,
  ADD COLUMN comparison jsonb,
  DROP CONSTRAINT geocoding_jobs_member_id_key,
  DROP CONSTRAINT geocoding_jobs_state_check,
  ADD CONSTRAINT geocoding_jobs_state_check CHECK (
    (batch_id IS NULL AND state IN ('pending', 'ambiguous', 'unmatched', 'failed')) OR
    (batch_id IS NOT NULL AND state IN ('pending', 'compared', 'stale', 'applied'))
  ),
  ADD UNIQUE (batch_id, member_id);

CREATE UNIQUE INDEX geocoding_automatic_member ON geocoding_jobs (member_id) WHERE batch_id IS NULL;
CREATE INDEX geocoding_member_comparisons ON geocoding_jobs (member_id) WHERE batch_id IS NOT NULL;
CREATE INDEX geocoding_batch_owner ON geocoding_batches (requested_by, id DESC);

CREATE OR REPLACE FUNCTION queue_member_geocoding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM geocoding_jobs WHERE member_id = NEW.id AND batch_id IS NULL;
  IF TG_OP = 'UPDATE' THEN
    UPDATE geocoding_jobs SET state = 'stale', comparison = NULL
    WHERE member_id = NEW.id AND batch_id IS NOT NULL AND state <> 'stale';
  END IF;
  IF NOT NEW.deleted AND NEW.member_status = 'active'
     AND nullif(trim(NEW.address_city), '') IS NOT NULL
     AND NOT EXISTS (SELECT FROM member_locations WHERE member_id = NEW.id) THEN
    INSERT INTO geocoding_jobs (member_id) VALUES (NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION clear_confirmed_geocoding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM geocoding_jobs WHERE member_id = NEW.member_id AND batch_id IS NULL;
  RETURN NEW;
END;
$$;
