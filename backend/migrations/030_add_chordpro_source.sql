-- Migration 030: Add ChordPro Source Column
-- Description: Add chordpro_source column to songs table for storing raw ChordPro format

-- Add chordpro_source column to songs table
ALTER TABLE songs
ADD COLUMN IF NOT EXISTS chordpro_source TEXT;

-- Add index for better performance on ChordPro queries
CREATE INDEX IF NOT EXISTS idx_songs_chordpro_source ON songs(id) WHERE chordpro_source IS NOT NULL;

-- Comment
COMMENT ON COLUMN songs.chordpro_source IS 'Raw ChordPro format source for songs - enables ChordPro editor mode';

-- Note: This column is optional and will coexist with the existing JSONB lyrics column
-- for backward compatibility. Songs can have either:
-- 1. Only lyrics (JSONB) - legacy format
-- 2. Only chordpro_source (TEXT) - new ChordPro format
-- 3. Both - for seamless migration and compatibility
