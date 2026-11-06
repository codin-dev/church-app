-- Servant types: the church's own list of positions (Pastor, Prezbiter, Diacon, ...), each with the
-- capabilities the code checks. Code never compares a position name; it reads these three flags.
--   leads_church        the account a member of this type claims gets the Pastor access role (which reads confidential letters)
--   signs_documents     can be picked as the main pastor on the printed documents
--   requires_male       only men can hold it
-- members.church_position stays text, and becomes a foreign key on the type name: renaming a type
-- renames it on every member (ON UPDATE CASCADE), and a type in use cannot be deleted.

CREATE TABLE servant_types (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  leads_church BOOLEAN NOT NULL DEFAULT false,
  signs_documents BOOLEAN NOT NULL DEFAULT false,
  requires_male BOOLEAN NOT NULL DEFAULT false
);

CREATE UNIQUE INDEX idx_servant_types_name_lower ON servant_types (LOWER(name));

-- The audit trigger on members records the clean-up below as made by this migration
SELECT set_config('app.audit_source', 'migration', true);

-- 1. Positions as typed by hand: trim them (an empty one means no position at all)
UPDATE members
SET church_position = NULLIF(BTRIM(church_position, E' \t\r\n '), '')
WHERE church_position IS NOT NULL
  AND church_position IS DISTINCT FROM NULLIF(BTRIM(church_position, E' \t\r\n '), '');

-- 2. Spellings that differ only by letter case become one: the usual spelling for the three
--    known positions, otherwise the most used one (then the first by name)
WITH counted AS (
  SELECT church_position AS name, LOWER(church_position) AS key, COUNT(*) AS uses
  FROM members WHERE church_position IS NOT NULL GROUP BY church_position
), canonical AS (
  SELECT DISTINCT ON (key) key,
    CASE key WHEN 'pastor' THEN 'Pastor' WHEN 'prezbiter' THEN 'Prezbiter' WHEN 'diacon' THEN 'Diacon' ELSE name END AS name
  FROM counted ORDER BY key, uses DESC, name
)
UPDATE members m SET church_position = c.name
FROM canonical c
WHERE LOWER(m.church_position) = c.key AND m.church_position <> c.name;

-- 3. Every position in use becomes a type. A database with accounts also gets the three usual ones,
--    so the list is never empty; a database without accounts stays empty until the church fills it.
--    Same rules as before: men only, and Pastor (any spelling) leads and signs.
WITH wanted AS (
  SELECT DISTINCT church_position AS name FROM members WHERE church_position IS NOT NULL
  UNION
  SELECT d.name FROM (VALUES ('Pastor'), ('Prezbiter'), ('Diacon')) AS d(name)
  WHERE EXISTS (SELECT 1 FROM users)
), ranked AS (
  SELECT name, LOWER(name) IN ('pastor', 'prezbiter', 'diacon') AS is_default FROM wanted
)
INSERT INTO servant_types (name, sort_order, leads_church, signs_documents, requires_male)
SELECT name,
  CASE LOWER(name)
    WHEN 'pastor' THEN 1 WHEN 'prezbiter' THEN 2 WHEN 'diacon' THEN 3
    ELSE 3 + ROW_NUMBER() OVER (PARTITION BY is_default ORDER BY LOWER(name), name)
  END,
  LOWER(name) = 'pastor', LOWER(name) = 'pastor', true
FROM ranked;

-- 4. The position is now one of the types
ALTER TABLE members
  ADD CONSTRAINT fk_members_church_position
  FOREIGN KEY (church_position) REFERENCES servant_types(name) ON UPDATE CASCADE ON DELETE RESTRICT;

COMMENT ON TABLE servant_types IS 'Church servant positions with the capabilities the code checks (leads_church, signs_documents, requires_male).';

-- 5. Every change to a type (create, rename, capabilities, delete) is kept in the audit log from migrations 057/059.
--    Added last, so the types created above are not logged as changes.
DROP TRIGGER IF EXISTS audit_servant_types ON servant_types;
CREATE TRIGGER audit_servant_types
  AFTER INSERT OR UPDATE OR DELETE ON servant_types
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('servant_type');
