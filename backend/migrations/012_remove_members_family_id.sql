-- Migration: Remove family_id from members table
-- Reason: We now use only family_relationships table as single source of truth
-- Date: 2025-10-06

-- Drop the family_id column from members table
ALTER TABLE members DROP COLUMN IF EXISTS family_id;

-- Drop the foreign key constraint if it still exists
-- (this may fail if already dropped, so we don't use IF EXISTS)
-- ALTER TABLE members DROP CONSTRAINT IF EXISTS members_family_id_fkey;

-- Note: family_relationships table is now the only source for family membership data
