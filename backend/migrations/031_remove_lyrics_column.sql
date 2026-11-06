-- Migration 031: Remove Lyrics Column
-- Description: Remove the old JSONB lyrics column as we've fully migrated to ChordPro format

-- Remove the old lyrics column
ALTER TABLE songs
DROP COLUMN IF EXISTS lyrics;

-- Note: This migration assumes all songs have been migrated to chordpro_source format
-- Make sure to run a migration script to convert any remaining songs before running this
