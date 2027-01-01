-- Schedule removal is an explicit operator action, never part of this update.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM singing_group_schedules) THEN
    RAISE EXCEPTION 'Șterge programările de cântări existente înainte de actualizare.';
  END IF;
END $$;

-- Keep permission ids and all existing grants.
UPDATE permissions SET name = 'manage_singing', resource = 'singing',
  description = 'Gestionează cântăreții și programările lor' WHERE name = 'manage_singing_groups';

CREATE TABLE singers (
  member_id integer PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  lead boolean NOT NULL,
  backup boolean NOT NULL,
  organ boolean NOT NULL DEFAULT false,
  service_restriction text CHECK (service_restriction IN ('Dimineata', 'Seara', 'none')),
  CHECK (lead OR backup OR organ)
);

-- Keep all capabilities. Conflicting restrictions require review before use.
INSERT INTO singers(member_id, lead, backup, service_restriction)
SELECT member_id, bool_or(voice_type = 'lead'), bool_or(voice_type = 'backup'),
  CASE WHEN count(DISTINCT service_restriction) > 1 THEN 'none' ELSE max(service_restriction) END
FROM singing_group_members GROUP BY member_id;

ALTER TABLE singing_group_schedules RENAME TO singing_schedules;
ALTER TABLE singing_group_slots RENAME TO singing_slots;
ALTER TABLE singing_group_ai_messages RENAME TO singing_ai_messages;
ALTER TABLE singing_group_slot_extras RENAME TO singing_assignments;
ALTER TABLE singing_assignments ADD COLUMN team_role text NOT NULL DEFAULT 'backup'
  CHECK (team_role IN ('lead', 'backup', 'organ', 'organLead', 'organBackup'));
ALTER TABLE singing_assignments ADD COLUMN position integer;
ALTER TABLE singing_assignments ADD UNIQUE (slot_id, position);

ALTER TABLE singing_slots DROP COLUMN singing_group_id;
DROP TABLE singing_group_slot_overrides, singing_group_members, singing_groups;
CREATE INDEX singing_assignments_member ON singing_assignments(member_id);
