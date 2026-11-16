-- Member tags: church-wide labels the people who handle member records put on members to find them again
-- («Necesită actualizare», «Necesită clarificarea membralității»…). A member can have any number of them.
-- Tags are internal: they are never shown to the member.
-- name_key is the name folded for case and diacritics (written by the service), so near-duplicates are refused.
-- system_key marks the tags the app ships and relies on: they can be renamed, not deleted.
CREATE TABLE IF NOT EXISTS member_tags (
    id SERIAL PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    name_key VARCHAR(60) NOT NULL UNIQUE,
    system_key VARCHAR(40) UNIQUE,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS member_tag_assignments (
    member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES member_tags(id) ON DELETE CASCADE,
    assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    assigned_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    PRIMARY KEY (member_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_member_tag_assignments_tag ON member_tag_assignments(tag_id);

-- Put on a member when a data update request is sent to them
INSERT INTO member_tags (name, name_key, system_key)
VALUES ('Necesită actualizare', 'necesita actualizare', 'needs_update')
ON CONFLICT (system_key) DO NOTHING;

-- A tag put on or taken off goes into the member's history. The tag's name is stored, not its id:
-- a tag can be renamed or deleted later and the entry keeps the name it had. Deleting a tag must remove
-- its assignments before the tag itself (the service does so), so the name can still be read here.
CREATE OR REPLACE FUNCTION audit_member_tag_change() RETURNS trigger AS $$
DECLARE
  rec member_tag_assignments := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  tag_name TEXT := (SELECT name FROM member_tags WHERE id = rec.tag_id);
BEGIN
  PERFORM audit_record(
    'member', rec.member_id, rec.member_id,
    CASE TG_OP WHEN 'INSERT' THEN 'tag_added' ELSE 'tag_removed' END,
    jsonb_build_object('tag', jsonb_build_object(
      'from', CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(tag_name) ELSE 'null'::jsonb END,
      'to', CASE WHEN TG_OP = 'INSERT' THEN to_jsonb(tag_name) ELSE 'null'::jsonb END
    ))
  );
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_member_tag_assignments ON member_tag_assignments;
CREATE TRIGGER audit_member_tag_assignments
  AFTER INSERT OR DELETE ON member_tag_assignments
  FOR EACH ROW EXECUTE FUNCTION audit_member_tag_change();
