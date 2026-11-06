-- Migration 028: Cantari (Songs) System
-- Description: Create tables for church song management with chord annotations and transposition

-- Song categories table (hybrid: predefined + custom)
CREATE TABLE IF NOT EXISTS song_categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) UNIQUE NOT NULL,
  is_predefined BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by INTEGER REFERENCES users(id)
);

-- Insert predefined categories
INSERT INTO song_categories (name, is_predefined) VALUES
  ('Închinare', true),          -- Worship
  ('Tineret', true),             -- Youth
  ('Crăciun', true),            -- Christmas
  ('Paște', true),              -- Easter
  ('Copii', true),              -- Children
  ('Evanghelizare', true),      -- Evangelism
  ('Rugăciune', true),          -- Prayer
  ('Cină', true)           -- Communion
ON CONFLICT (name) DO NOTHING;

-- Main songs table
CREATE TABLE IF NOT EXISTS songs (
  id SERIAL PRIMARY KEY,

  -- Basic info
  title VARCHAR(255) NOT NULL,
  number VARCHAR(50),  -- Optional, non-unique (e.g., "123" from Harfa)

  -- Musical info
  original_key VARCHAR(10),  -- e.g., "E", "Ab", "C#m"
  tempo VARCHAR(50),         -- e.g., "120 BPM" or "Moderate"
  time_signature VARCHAR(10), -- e.g., "4/4", "3/4", "6/8"

  -- Content (stored as JSONB for flexible chord annotation)
  lyrics JSONB NOT NULL DEFAULT '{"lines": []}',
  -- Structure: { "lines": [{ "text": "Amazing grace...", "chords": [{"position": 0, "chord": "G"}] }] }

  -- Additional info
  category_id INTEGER REFERENCES song_categories(id) ON DELETE SET NULL,
  notes TEXT,  -- Footer notes for the song
  author VARCHAR(255),  -- Composer/lyricist
  copyright VARCHAR(255), -- Copyright info

  -- Tracking
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by INTEGER REFERENCES users(id),
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted BOOLEAN NOT NULL DEFAULT false,
  deleted_at TIMESTAMP,
  deleted_by INTEGER REFERENCES users(id)
);

-- Indexes for better performance
CREATE INDEX IF NOT EXISTS idx_songs_title ON songs(title) WHERE deleted = false;
CREATE INDEX IF NOT EXISTS idx_songs_number ON songs(number) WHERE deleted = false AND number IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_songs_category ON songs(category_id) WHERE deleted = false;
CREATE INDEX IF NOT EXISTS idx_songs_original_key ON songs(original_key) WHERE deleted = false;
CREATE INDEX IF NOT EXISTS idx_songs_lyrics_text ON songs USING gin ((lyrics->'lines')) WHERE deleted = false;

-- Function to update updated_at timestamp (reuse if exists)
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update updated_at timestamp
DROP TRIGGER IF EXISTS trigger_songs_updated_at ON songs;
CREATE TRIGGER trigger_songs_updated_at
BEFORE UPDATE ON songs
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- Function to validate chord format (basic validation)
CREATE OR REPLACE FUNCTION validate_chord(chord TEXT)
RETURNS BOOLEAN AS $$
BEGIN
  -- Basic validation: chord should start with A-G, optionally followed by # or b
  -- and then optional quality (m, 7, maj7, sus4, etc.)
  RETURN chord ~ '^[A-G](#|b)?(m|maj|min|dim|aug|sus|add|[0-9])*(/[A-G](#|b)?)?$';
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Function to get chords from a song's lyrics
CREATE OR REPLACE FUNCTION get_song_chords(song_id INTEGER)
RETURNS TEXT[] AS $$
DECLARE
  all_chords TEXT[];
  line_data JSONB;
  chord_data JSONB;
BEGIN
  all_chords := ARRAY[]::TEXT[];

  -- Extract all chords from all lines
  FOR line_data IN
    SELECT jsonb_array_elements(lyrics->'lines')
    FROM songs
    WHERE id = song_id
  LOOP
    IF line_data ? 'chords' THEN
      FOR chord_data IN
        SELECT jsonb_array_elements(line_data->'chords')
      LOOP
        IF chord_data ? 'chord' THEN
          all_chords := array_append(all_chords, chord_data->>'chord');
        END IF;
      END LOOP;
    END IF;
  END LOOP;

  RETURN all_chords;
END;
$$ LANGUAGE plpgsql;

-- Comments
COMMENT ON TABLE song_categories IS 'Categories for organizing songs (predefined + custom)';
COMMENT ON TABLE songs IS 'Church songs with chord annotations and metadata';
COMMENT ON COLUMN songs.lyrics IS 'JSONB structure: {"lines": [{"text": "lyrics...", "chords": [{"position": 0, "chord": "G"}]}]}';
COMMENT ON FUNCTION validate_chord(TEXT) IS 'Validates chord notation format';
COMMENT ON FUNCTION get_song_chords(INTEGER) IS 'Extracts all chords from a song for validation/analysis';
