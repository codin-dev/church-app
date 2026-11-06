-- Document registry (registru de intrare-iesire): one gapless number series per year.
-- Rows are never deleted; a wrong number is cancelled and stays in the series.

CREATE TABLE registry_years (
  year INTEGER PRIMARY KEY,
  next_number INTEGER NOT NULL,
  start_number INTEGER NOT NULL,
  start_confirmed_at TIMESTAMPTZ,
  start_confirmed_by INTEGER REFERENCES users(id),
  closed_at TIMESTAMPTZ,
  closed_by INTEGER REFERENCES users(id),
  closing_note TEXT
);

CREATE TABLE registry_entries (
  id SERIAL PRIMARY KEY,
  year INTEGER NOT NULL REFERENCES registry_years(year),
  number INTEGER NOT NULL,
  registered_on DATE NOT NULL,
  direction VARCHAR(3) NOT NULL CHECK (direction IN ('in', 'out')),
  category VARCHAR(30) NOT NULL CHECK (category IN
    ('registration_request', 'baptism_request', 'certificate_request', 'certificate', 'manual')),
  subject VARCHAR(500) NOT NULL,
  counterparty VARCHAR(255),
  -- No FK on source_id: sources may be deleted, the number stays
  source_type VARCHAR(30) CHECK (source_type IN
    ('registration_request', 'baptism_request', 'certificate_request', 'certificate')),
  source_id INTEGER,
  linked_entry_id INTEGER REFERENCES registry_entries(id),
  is_legacy_import BOOLEAN NOT NULL DEFAULT FALSE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cancelled_at TIMESTAMPTZ,
  cancelled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  cancel_reason VARCHAR(500),
  UNIQUE (year, number)
);

-- One live number per source document; a re-issued certificate keeps its cancelled numbers too
CREATE UNIQUE INDEX idx_registry_entries_source
  ON registry_entries (source_type, source_id) WHERE source_id IS NOT NULL AND cancelled_at IS NULL;
CREATE INDEX idx_registry_entries_year_number ON registry_entries (year, number DESC);
-- "rezolvată prin nr. Y" looks rows up by the entry they point at
CREATE INDEX idx_registry_entries_linked_entry ON registry_entries (linked_entry_id) WHERE linked_entry_id IS NOT NULL;

-- Audit trail on the audit log from migrations 057/059
CREATE FUNCTION audit_registry_entry() RETURNS trigger AS $$
BEGIN
  PERFORM audit_record('registry_entry', NEW.id, NULL,
    CASE
      WHEN TG_OP = 'INSERT' THEN 'created'
      WHEN NEW.cancelled_at IS NOT NULL AND OLD.cancelled_at IS NULL THEN 'cancelled'
      ELSE 'updated'
    END,
    audit_diff(CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END, to_jsonb(NEW), TG_OP = 'INSERT'));
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_registry_entries
  AFTER INSERT OR UPDATE ON registry_entries
  FOR EACH ROW EXECUTE FUNCTION audit_registry_entry();

-- A number is never deleted or moved
CREATE FUNCTION guard_registry_entry() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Registrul nu permite ștergerea numerelor';
  END IF;
  IF NEW.number IS DISTINCT FROM OLD.number
     OR NEW.year IS DISTINCT FROM OLD.year
     OR NEW.registered_on IS DISTINCT FROM OLD.registered_on
     OR NEW.direction IS DISTINCT FROM OLD.direction THEN
    RAISE EXCEPTION 'Registrul nu permite modificarea numărului, anului, datei sau direcției';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_guard_registry_entries
  BEFORE UPDATE OR DELETE ON registry_entries
  FOR EACH ROW EXECUTE FUNCTION guard_registry_entry();

-- Permissions
INSERT INTO permissions (name, description, resource, action, created_at)
VALUES
  ('view_document_registry', 'View the document registry', 'document_registry', 'view', NOW()),
  ('take_registry_numbers', 'Take numbers and add manual entries in the document registry', 'document_registry', 'take_numbers', NOW()),
  ('manage_document_registry', 'Manage the document registry (cancel numbers, close years)', 'document_registry', 'manage', NOW())
ON CONFLICT (name) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name IN ('admin', 'secretary')
AND p.name IN ('view_document_registry', 'take_registry_numbers', 'manage_document_registry')
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'pastor'
AND p.name IN ('view_document_registry', 'take_registry_numbers')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Current year starts above every number already given: the certificate counter and the
-- numeric certificate numbers issued this Bucharest year. The secretary confirms or raises it
-- from the page before any number is given (the counter may hold non-numeric text: it is ignored).
INSERT INTO registry_years (year, start_number, next_number)
SELECT s.year, s.start_number, s.start_number
FROM (
  SELECT EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Europe/Bucharest'))::int AS year,
         GREATEST(
           COALESCE((SELECT CASE WHEN setting_value ~ '^\d{1,9}$' THEN setting_value::int END
                     FROM church_settings WHERE setting_key = 'certificate_counter'), 0),
           COALESCE((SELECT MAX(CASE WHEN c.certificate_number ~ '^\d{1,9}$' THEN c.certificate_number::int END)
                     FROM certificates c
                     WHERE EXTRACT(YEAR FROM ((c.issued_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Europe/Bucharest'))
                           = EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Europe/Bucharest'))), 0)
         ) + 1 AS start_number
) s
ON CONFLICT (year) DO NOTHING;

-- The audit trigger above records the import below as made by this migration
SELECT set_config('app.audit_source', 'migration', true);

-- Certificates already numbered this year, below the start number, keep their number in the registry
INSERT INTO registry_entries
  (year, number, registered_on, direction, category, subject, source_type, source_id, is_legacy_import, created_at)
-- issued_at is a TIMESTAMP without time zone written in the session time zone: read it as such, then view it in Bucharest.
-- The number cast is guarded by CASE (WHERE evaluation order is not guaranteed) and limited to 9 digits (int range).
SELECT ry.year,
       CASE WHEN c.certificate_number ~ '^\d{1,9}$' THEN c.certificate_number::int END,
       ((c.issued_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Europe/Bucharest')::date,
       'out', 'certificate',
       'Adeverință · ' || COALESCE(cr.member_full_name, ''), 'certificate', c.id, TRUE, c.issued_at
FROM certificates c
JOIN certificate_requests cr ON cr.id = c.request_id
JOIN registry_years ry
  ON ry.year = EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Europe/Bucharest'))::int
WHERE EXTRACT(YEAR FROM ((c.issued_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'Europe/Bucharest')) = ry.year
  AND CASE WHEN c.certificate_number ~ '^\d{1,9}$' THEN c.certificate_number::int END < ry.start_number
ON CONFLICT DO NOTHING;
