-- One current work item per person. A new identity on every move also covers A -> B -> A.
CREATE TABLE geocoding_jobs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id INTEGER NOT NULL UNIQUE REFERENCES members(id) ON DELETE CASCADE,
  state TEXT NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending', 'ambiguous', 'unmatched', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX geocoding_ready ON geocoding_jobs (available_at, id) WHERE state = 'pending';

-- Runs after invalidate_member_location (triggers run in name order).
CREATE FUNCTION queue_member_geocoding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM geocoding_jobs WHERE member_id = NEW.id;
  IF NOT NEW.deleted AND NEW.member_status = 'active'
     AND nullif(trim(NEW.address_city), '') IS NOT NULL
     AND NOT EXISTS (SELECT FROM member_locations WHERE member_id = NEW.id) THEN
    INSERT INTO geocoding_jobs (member_id) VALUES (NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER queue_new_member_geocoding AFTER INSERT ON members
FOR EACH ROW EXECUTE FUNCTION queue_member_geocoding();

CREATE TRIGGER queue_changed_member_geocoding AFTER UPDATE ON members
FOR EACH ROW WHEN (
  (OLD.deleted, OLD.member_status, OLD.address_city, OLD.address_street, OLD.address_street_no,
   OLD.address_block_no, OLD.address_stairway, OLD.address_floor, OLD.address_appartment_no)
  IS DISTINCT FROM
  (NEW.deleted, NEW.member_status, NEW.address_city, NEW.address_street, NEW.address_street_no,
   NEW.address_block_no, NEW.address_stairway, NEW.address_floor, NEW.address_appartment_no)
)
EXECUTE FUNCTION queue_member_geocoding();

-- A manual correction closes pending work and any outstanding review for this record.
CREATE FUNCTION clear_confirmed_geocoding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM geocoding_jobs WHERE member_id = NEW.member_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER clear_confirmed_geocoding AFTER INSERT OR UPDATE ON member_locations
FOR EACH ROW WHEN (NEW.precision_level = 'confirmed')
EXECUTE FUNCTION clear_confirmed_geocoding();

INSERT INTO geocoding_jobs (member_id)
SELECT m.id FROM members m
WHERE NOT m.deleted AND m.member_status = 'active'
  AND nullif(trim(m.address_city), '') IS NOT NULL
  AND NOT EXISTS (SELECT FROM member_locations WHERE member_id = m.id)
ON CONFLICT (member_id) DO NOTHING;
