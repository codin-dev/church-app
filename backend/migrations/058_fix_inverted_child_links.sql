-- "Adaugă aparținător" stored parent/child links the wrong way round:
--   (child, 'child', parent) and (parent, 'parent', child)
-- instead of the convention every other path uses:
--   (parent, 'child', child) and (child, 'parent', parent)
-- Turn them around. A link is only touched when the ages make the direction certain:
-- the one named as parent is at least 12 years older than the one named as child.
-- The audit trigger records every change, attributed to this migration.

SELECT set_config('app.audit_source', 'migration', true);

CREATE TEMP TABLE inverted_child_links AS
SELECT fr.id
FROM family_relationships fr
JOIN members m ON m.id = fr.member_id
JOIN members r ON r.id = fr.related_member_id
WHERE (fr.relationship_type = 'child' AND m.birth_date >= r.birth_date + INTERVAL '12 years')
   OR (fr.relationship_type = 'parent' AND r.birth_date >= m.birth_date + INTERVAL '12 years');

-- Where the correct link already exists too, the wrong one is just removed
DELETE FROM family_relationships fr
USING inverted_child_links i
WHERE fr.id = i.id
  AND EXISTS (
    SELECT 1 FROM family_relationships ok
    WHERE ok.family_id = fr.family_id
      AND ok.member_id = fr.member_id
      AND ok.related_member_id = fr.related_member_id
      AND ok.relationship_type = CASE fr.relationship_type WHEN 'child' THEN 'parent' ELSE 'child' END
  );

UPDATE family_relationships fr
SET relationship_type = CASE fr.relationship_type WHEN 'child' THEN 'parent' ELSE 'child' END,
    updated_at = CURRENT_TIMESTAMP
FROM inverted_child_links i
WHERE fr.id = i.id;

DROP TABLE inverted_child_links;
