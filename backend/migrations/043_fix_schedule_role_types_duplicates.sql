-- Fix duplicate schedule_role_types rows
-- Keep the lowest id for each (name, ministry_role_id) pair
DELETE FROM schedule_role_types
WHERE id NOT IN (
  SELECT MIN(id)
  FROM schedule_role_types
  GROUP BY name, ministry_role_id
);

-- Add unique constraint to prevent future duplicates
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_schedule_role_types_name_role') THEN
    ALTER TABLE schedule_role_types
    ADD CONSTRAINT uq_schedule_role_types_name_role UNIQUE (name, ministry_role_id);
  END IF;
END $$;
