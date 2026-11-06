-- Migration 019: Refactor Former Members System
-- Move from separate former_members table to member_status field in members table
-- This simplifies maintenance and provides single source of truth

-- Step 1: Add new columns to members table
ALTER TABLE members ADD COLUMN member_status VARCHAR(20) DEFAULT 'active' NOT NULL;
ALTER TABLE members ADD COLUMN left_date TIMESTAMP;
ALTER TABLE members ADD COLUMN reason_for_leaving VARCHAR(50);
ALTER TABLE members ADD COLUMN transfer_to_church VARCHAR(255);
ALTER TABLE members ADD COLUMN left_notes TEXT;
ALTER TABLE members ADD COLUMN moved_by INTEGER REFERENCES users(id);

-- Step 2: Add constraints for member_status
ALTER TABLE members ADD CONSTRAINT chk_member_status
  CHECK (member_status IN ('active', 'transfer', 'excluded', 'deceased', 'manual'));

-- Step 3: Migrate data from former_members to members
UPDATE members m
SET
  member_status = CASE fm.reason_for_leaving
    WHEN 'transfer' THEN 'transfer'
    WHEN 'deceased' THEN 'deceased'
    WHEN 'manual' THEN 'manual'
    ELSE 'manual'
  END,
  left_date = fm.left_date,
  reason_for_leaving = fm.reason_for_leaving,
  transfer_to_church = fm.transfer_to_church,
  left_notes = fm.notes,
  moved_by = fm.moved_by,
  deleted = false  -- Un-soft-delete them so they appear in queries with status filter
FROM former_members fm
WHERE m.id = fm.original_member_id;

-- Step 4: Create indexes for efficient filtering
CREATE INDEX idx_members_status ON members(member_status);
CREATE INDEX idx_members_left_date ON members(left_date);
CREATE INDEX idx_members_reason ON members(reason_for_leaving);

-- Step 5: DROP former_members table (no ghost code!)
DROP TABLE IF EXISTS former_members CASCADE;

-- Step 6: Add comments for documentation
COMMENT ON COLUMN members.member_status IS 'Member status: active, transfer (moved to another church), excluded (disciplinary), deceased, manual (admin action)';
COMMENT ON COLUMN members.left_date IS 'Date when member left or status changed from active';
COMMENT ON COLUMN members.reason_for_leaving IS 'Detailed reason for leaving (matches member_status for consistency)';
COMMENT ON COLUMN members.transfer_to_church IS 'Church name if status is transfer';
COMMENT ON COLUMN members.left_notes IS 'Additional notes about why member left';
COMMENT ON COLUMN members.moved_by IS 'User ID who changed the member status';
