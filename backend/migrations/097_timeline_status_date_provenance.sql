ALTER TABLE member_status_history
  ADD COLUMN effective_date_verified BOOLEAN NOT NULL DEFAULT true;

-- Migration 092 used the record update date when the departure date was missing.
-- Those rows used the migration time as created_at. Keep the existing status history
-- intact, but do not use a date close to that migration unless the old departure
-- date still corroborates it. A previous calendar day accounts for a run near midnight.
DO $$
DECLARE
  history_migration_at TIMESTAMP;
BEGIN
  IF to_regclass('pgmigrations') IS NULL THEN
    RETURN;
  END IF;

  SELECT min(run_on) INTO history_migration_at
  FROM pgmigrations
  WHERE name IN ('092_member_status_history', '092_member_status_history.sql');

  IF history_migration_at IS NOT NULL THEN
    UPDATE member_status_history h
    SET effective_date_verified = false
    FROM members m
    WHERE h.member_id = m.id
      AND h.status <> 'active'
      AND h.created_at::timestamp <= history_migration_at
      AND (
        h.created_at::date >= history_migration_at::date - 1
        OR h.effective_date <> h.created_at::date
      )
      AND (
        h.status IS DISTINCT FROM m.member_status
        OR h.effective_date IS DISTINCT FROM m.left_date::date
      );
  END IF;
END $$;
