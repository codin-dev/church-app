-- Map access is opt-in. The admin role already passes all permission checks.
INSERT INTO permissions (name, description, resource, action) VALUES
  ('view_community_map', 'Vede distribuția pe zone pe harta comunității', 'community_map', 'view'),
  ('view_map_locations', 'Vede persoanele și locațiile exacte pe hartă', 'community_map', 'locations')
ON CONFLICT (name) DO NOTHING;

-- Keep coordinates out of existing member queries, exports and audit snapshots.
CREATE TABLE member_locations (
  member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  precision_level TEXT NOT NULL CHECK (precision_level IN ('confirmed', 'house', 'street', 'locality'))
);

-- Every address write path (including imports and approved edits) invalidates the old pin.
CREATE FUNCTION invalidate_member_location() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM member_locations WHERE member_id = OLD.id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER invalidate_member_location AFTER UPDATE ON members
FOR EACH ROW WHEN (
  NEW.deleted OR
  (OLD.address_city, OLD.address_street, OLD.address_street_no, OLD.address_block_no,
   OLD.address_stairway, OLD.address_floor, OLD.address_appartment_no)
  IS DISTINCT FROM
  (NEW.address_city, NEW.address_street, NEW.address_street_no, NEW.address_block_no,
   NEW.address_stairway, NEW.address_floor, NEW.address_appartment_no)
)
EXECUTE FUNCTION invalidate_member_location();
