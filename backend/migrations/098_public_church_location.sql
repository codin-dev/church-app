CREATE TABLE church_location_publication (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  version bigint NOT NULL DEFAULT 0,
  needs_confirmation boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT false
);

INSERT INTO church_location_publication DEFAULT VALUES;

CREATE FUNCTION church_location_address_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP <> 'DELETE' AND NEW.setting_key IN ('church_address', 'church_locality')
      AND (TG_OP = 'INSERT' OR OLD.setting_value IS DISTINCT FROM NEW.setting_value))
     OR (TG_OP = 'DELETE' AND OLD.setting_key IN ('church_address', 'church_locality')) THEN
    UPDATE church_location_publication
    SET version = version + 1, needs_confirmation = true, published = false;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER church_location_address_changed
AFTER INSERT OR UPDATE OF setting_value OR DELETE ON church_settings
FOR EACH ROW EXECUTE FUNCTION church_location_address_changed();
