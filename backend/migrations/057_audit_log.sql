-- Append-only change log for church records: members, families and family links.
-- Triggers record every write to these tables, whichever code path made it, with the
-- field-level diff (value before and after). The application names the actor (and
-- optionally the source) through transaction-local settings: app.actor_user_id and
-- app.audit_source (see backend/src/audit/actor.ts).

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  entity_type VARCHAR(50) NOT NULL,
  entity_id INTEGER NOT NULL,
  -- The member the change is about, so a member's history also shows their family links
  subject_member_id INTEGER,
  action VARCHAR(50) NOT NULL,
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  -- The actor's name when the change was made, kept even if the account is removed later
  actor_name VARCHAR(255),
  source VARCHAR(50),
  -- { field: { from, to } }
  changes JSONB NOT NULL DEFAULT '{}',
  -- Rows written by one transaction are one action for the reader (e.g. a child and its links)
  tx_id BIGINT NOT NULL DEFAULT txid_current(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_entity ON audit_log(entity_type, entity_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_subject ON audit_log(subject_member_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_actor ON audit_log(actor_user_id, created_at DESC);

-- Entries are never edited or removed. The only update allowed is the foreign key
-- clearing actor_user_id when an account is deleted; actor_name keeps who it was.
CREATE OR REPLACE FUNCTION audit_log_append_only() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.actor_user_id IS NULL
     AND (to_jsonb(NEW) - 'actor_user_id') = (to_jsonb(OLD) - 'actor_user_id') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'audit_log nu poate fi modificat sau șters';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_log_append_only ON audit_log;
CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();

-- Writes one entry, attributed to the actor of the current transaction.
-- Used by the triggers below and by changes the application records itself.
CREATE OR REPLACE FUNCTION audit_record(
  p_entity_type TEXT, p_entity_id INTEGER, p_subject_member_id INTEGER, p_action TEXT, p_changes JSONB
) RETURNS void AS $$
DECLARE
  actor INTEGER := NULLIF(current_setting('app.actor_user_id', true), '')::INTEGER;
BEGIN
  INSERT INTO audit_log (entity_type, entity_id, subject_member_id, action, actor_user_id, actor_name, source, changes)
  VALUES (
    p_entity_type, p_entity_id, p_subject_member_id, p_action, actor,
    (SELECT COALESCE(m.full_name, u.display_name, u.email)
       FROM users u LEFT JOIN members m ON m.id = u.member_id
      WHERE u.id = actor),
    NULLIF(current_setting('app.audit_source', true), ''),
    p_changes
  );
END;
$$ LANGUAGE plpgsql;

-- { field: { from, to } } for the fields that differ, leaving out bookkeeping columns.
-- On a creation, empty fields are left out too: there is nothing to say about them.
CREATE OR REPLACE FUNCTION audit_diff(old_row JSONB, new_row JSONB, creating BOOLEAN) RETURNS JSONB AS $$
DECLARE
  ignored TEXT[] := ARRAY['id', 'created_at', 'updated_at', 'created_by', 'updated_by', 'moved_by'];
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
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_members ON members;
CREATE TRIGGER audit_members
  AFTER INSERT OR UPDATE OR DELETE ON members
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();

DROP TRIGGER IF EXISTS audit_families ON families;
CREATE TRIGGER audit_families
  AFTER INSERT OR UPDATE OR DELETE ON families
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();

DROP TRIGGER IF EXISTS audit_family_relationships ON family_relationships;
CREATE TRIGGER audit_family_relationships
  AFTER INSERT OR UPDATE OR DELETE ON family_relationships
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();
