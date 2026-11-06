-- Migration 032: Create Service Playlists System
-- Description: Create tables for managing service playlists (order of songs for church services)

-- Create service_playlists table
CREATE TABLE IF NOT EXISTS service_playlists (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  service_date DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  archived_at TIMESTAMP
);

-- Create service_playlist_songs junction table
CREATE TABLE IF NOT EXISTS service_playlist_songs (
  id SERIAL PRIMARY KEY,
  playlist_id INTEGER NOT NULL REFERENCES service_playlists(id) ON DELETE CASCADE,
  song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  order_index INTEGER NOT NULL,
  added_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  added_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(playlist_id, song_id)
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_service_playlists_active ON service_playlists(is_active) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_service_playlists_date ON service_playlists(service_date DESC);
CREATE INDEX IF NOT EXISTS idx_service_playlists_archived ON service_playlists(archived_at) WHERE archived_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_service_playlist_songs_playlist ON service_playlist_songs(playlist_id, order_index);
CREATE INDEX IF NOT EXISTS idx_service_playlist_songs_song ON service_playlist_songs(song_id);

-- Add comments
COMMENT ON TABLE service_playlists IS 'Service playlists containing ordered list of songs for church services';
COMMENT ON TABLE service_playlist_songs IS 'Junction table linking songs to service playlists with ordering';
COMMENT ON COLUMN service_playlists.is_active IS 'Only one playlist can be active at a time (the current/upcoming service)';
COMMENT ON COLUMN service_playlists.archived_at IS 'When this playlist was archived (moved to history)';
COMMENT ON COLUMN service_playlist_songs.order_index IS 'Order of song in the playlist (0-based)';

-- Constraint: Only one active playlist at a time
CREATE UNIQUE INDEX IF NOT EXISTS idx_service_playlists_single_active
ON service_playlists(is_active)
WHERE is_active = true;
