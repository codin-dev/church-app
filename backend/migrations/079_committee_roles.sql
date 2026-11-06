-- Committee roles: the church's own list of roles a committee member can hold (Pastor, Secretar, ...).
-- The key is stable and never edited: committee_members.role stores it, and the code may compare it.
-- The label is what people read and can be renamed freely. Roles give no access: they only describe
-- who does what in a committee.
--   key         generated from the label when the role is created (slugify), never changed afterwards
--   label       shown to people, unique ignoring letter case
--   sort_order  the order roles are listed and committee members are shown in
--   id          only for the audit log, which identifies a row by an integer

CREATE TABLE committee_roles (
  key VARCHAR(50) PRIMARY KEY,
  label VARCHAR(255) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  id SERIAL NOT NULL UNIQUE
);

CREATE UNIQUE INDEX idx_committee_roles_label_lower ON committee_roles (LOWER(label));

-- The six roles every committee already used, with their labels and order. They are generic, so
-- an empty database gets them too.
INSERT INTO committee_roles (key, label, sort_order) VALUES
  ('pastor', 'Pastor', 1),
  ('conducator', 'Conducător', 2),
  ('secretar', 'Secretar', 3),
  ('casier', 'Casier', 4),
  ('cenzor', 'Cenzor', 5),
  ('membru', 'Membru', 6);

-- A role found on a committee member but not among the six (the old CHECK allowed only those, so this is
-- a safety net) becomes a role of its own: nobody loses their role. A label that clashes
-- with an existing one gets its key appended.
INSERT INTO committee_roles (key, label, sort_order)
SELECT d.role,
  CASE WHEN EXISTS (SELECT 1 FROM committee_roles r WHERE LOWER(r.label) = LOWER(d.role)) THEN d.role || ' (' || d.role || ')' ELSE d.role END,
  6 + ROW_NUMBER() OVER (ORDER BY d.role)
FROM (SELECT DISTINCT role FROM committee_members) d
WHERE NOT EXISTS (SELECT 1 FROM committee_roles r WHERE r.key = d.role);

-- The fixed list of six goes away; the role must now be one of the rows above
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'committee_members'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE committee_members DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE committee_members
  ADD CONSTRAINT fk_committee_members_role
  FOREIGN KEY (role) REFERENCES committee_roles(key) ON UPDATE RESTRICT ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_committee_members_role ON committee_members(role);

COMMENT ON TABLE committee_roles IS 'Roles a committee member can hold. The key is stable (committee_members.role); the label is editable.';

-- Every change to a role (create, rename, order, delete) is kept in the audit log from migrations 057/059.
-- Added last, so the roles created above are not logged as changes.
DROP TRIGGER IF EXISTS audit_committee_roles ON committee_roles;
CREATE TRIGGER audit_committee_roles
  AFTER INSERT OR UPDATE OR DELETE ON committee_roles
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('committee_role');
