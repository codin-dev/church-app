-- Migration: Add church_position to members table
-- Allows tracking of church servants (slujitori biserică) and their roles
-- Date: 2025-11-11

-- Add church_position column to members table (idempotent)
-- This field will store the member's position/role in the church (e.g., Pastor, Diacon, Cantor, etc.)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'members' AND column_name = 'church_position'
  ) THEN
    ALTER TABLE members ADD COLUMN church_position VARCHAR(255);
  END IF;
END $$;

-- Create index for efficient filtering of church servants (idempotent)
CREATE INDEX IF NOT EXISTS idx_members_church_position ON members(church_position) WHERE church_position IS NOT NULL;

-- Common church positions in Romanian churches:
-- Pastor - Pastor
-- Diacon - Deacon
-- Presbiter - Elder
-- Cantor - Cantor/Worship Leader
-- Administrator - Administrator
-- Secretar - Secretary
-- Casier - Treasurer
-- etc.

COMMENT ON COLUMN members.church_position IS 'Church position/role for servants (slujitori biserică). NULL for regular members.';
