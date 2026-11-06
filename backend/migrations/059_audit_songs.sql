-- Change history for songs and song categories, on the audit log from migration 057,
-- and indexes for reading account and role history page by page.
-- The row trigger gains a generic branch: a table passes its entity name as the trigger
-- argument, so the next audited tables need only a CREATE TRIGGER line.
-- deleted_at / deleted_by join the bookkeeping columns: a soft delete is read from `deleted`.

CREATE OR REPLACE FUNCTION audit_diff(old_row JSONB, new_row JSONB, creating BOOLEAN) RETURNS JSONB AS $$
DECLARE
  ignored TEXT[] := ARRAY['id', 'created_at', 'updated_at', 'created_by', 'updated_by', 'moved_by', 'deleted_at', 'deleted_by'];
  changes JSONB := '{}'::jsonb;
  field TEXT;
BEGIN
  old_row := COALESCE(old_row, '{}'::jsonb) - ignored;
  new_row := COALESCE(new_row, '{}'::jsonb) - ignored;
  FOR field IN SELECT jsonb_object_keys(old_row || new_row) LOOP
    IF (old_row -> field) IS DISTINCT FROM (new_row -> field)
       AND NOT (creating AND new_row -> field = 'null'::jsonb) THEN
      changes := changes || jsonb_build_object(field, jsonb_build_object('from', old_row -> field, 'to', new_row -> field));
    END IF;
  END LOOP;
  RETURN changes;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

CREATE OR REPLACE FUNCTION audit_row_change() RETURNS trigger AS $$
DECLARE
  old_row JSONB := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  new_row JSONB := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  rec JSONB := COALESCE(new_row, old_row);
  changes JSONB := audit_diff(old_row, new_row, TG_OP = 'INSERT');
  action TEXT;
BEGIN
  IF changes = '{}'::jsonb THEN
    RETURN NULL;
  END IF;

  IF TG_TABLE_NAME = 'members' THEN
    action := CASE
      WHEN TG_OP = 'INSERT' THEN 'created'
      WHEN TG_OP = 'DELETE' THEN 'deleted'
      WHEN changes ? 'deleted' AND (new_row ->> 'deleted')::BOOLEAN THEN 'deleted'
      WHEN changes ? 'deleted' THEN 'restored'
      WHEN changes ? 'member_status' THEN 'status_changed'
      ELSE 'updated'
    END;
    PERFORM audit_record('member', (rec ->> 'id')::INTEGER, (rec ->> 'id')::INTEGER, action, changes);

  ELSIF TG_TABLE_NAME = 'families' THEN
    action := CASE TG_OP WHEN 'INSERT' THEN 'created' WHEN 'DELETE' THEN 'deleted' ELSE 'updated' END;
    PERFORM audit_record('family', (rec ->> 'id')::INTEGER, NULL, action, changes);

  ELSIF TG_TABLE_NAME = 'family_relationships' THEN
    action := CASE TG_OP WHEN 'INSERT' THEN 'link_added' WHEN 'DELETE' THEN 'link_removed' ELSE 'link_changed' END;
    -- The whole link on both sides, so the reader sees what it was and what it became
    changes := jsonb_build_object('link', jsonb_build_object(
      'from', old_row - ARRAY['id', 'created_at', 'updated_at'],
      'to', new_row - ARRAY['id', 'created_at', 'updated_at']
    ));
    PERFORM audit_record('family', (rec ->> 'family_id')::INTEGER, (rec ->> 'member_id')::INTEGER, action, changes);
    -- A link moved to another family belongs to that family's history too
    IF TG_OP = 'UPDATE' AND (old_row ->> 'family_id') IS DISTINCT FROM (new_row ->> 'family_id') THEN
      PERFORM audit_record('family', (old_row ->> 'family_id')::INTEGER, NULL, action, changes);
    END IF;
    -- A link handed to another member (merging duplicates) stays in the first member's history too
    IF TG_OP = 'UPDATE' AND (old_row ->> 'member_id') IS DISTINCT FROM (new_row ->> 'member_id') THEN
      PERFORM audit_record('member', (old_row ->> 'member_id')::INTEGER, (old_row ->> 'member_id')::INTEGER, action, changes);
    END IF;

  ELSE
    -- Any other audited table: the trigger names the entity; a `deleted` flag is a soft delete
    action := CASE
      WHEN TG_OP = 'INSERT' THEN 'created'
      WHEN TG_OP = 'DELETE' THEN 'deleted'
      WHEN changes ? 'deleted' AND (new_row ->> 'deleted')::BOOLEAN THEN 'deleted'
      WHEN changes ? 'deleted' THEN 'restored'
      ELSE 'updated'
    END;
    PERFORM audit_record(TG_ARGV[0], (rec ->> 'id')::INTEGER, NULL, action, changes);
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_songs ON songs;
CREATE TRIGGER audit_songs
  AFTER INSERT OR UPDATE OR DELETE ON songs
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('song');

DROP TRIGGER IF EXISTS audit_song_categories ON song_categories;
CREATE TRIGGER audit_song_categories
  AFTER INSERT OR UPDATE OR DELETE ON song_categories
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('song_category');

-- Account and role history pages read the access log newest first, by id
CREATE INDEX IF NOT EXISTS idx_access_audit_user_id ON access_audit_log(target_user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_access_audit_role_id ON access_audit_log(target_role_id, id DESC);
