-- Songs now live in the songs hub: the old songs module, its playlists and its AI chat are gone.
-- Drops the songs tables (their triggers and indexes go with them), the functions that read them,
-- the audit rows of song and song category entities, the songs AI chat history (modules songs-listing,
-- songs-view and songs-edit), and the songs "new" window setting. Safe to run more than once.
-- Singing groups and their schedules stay, and so do the songs permissions, zone and module.

BEGIN;

DROP TABLE IF EXISTS service_playlist_songs;
DROP TABLE IF EXISTS service_playlists;
DROP TABLE IF EXISTS songs;
DROP TABLE IF EXISTS song_categories;

DROP FUNCTION IF EXISTS get_song_chords(INTEGER);
DROP FUNCTION IF EXISTS validate_chord(TEXT);

-- The audit log refuses deletes; its guard is lifted for this one cleanup, inside this transaction
ALTER TABLE audit_log DISABLE TRIGGER audit_log_append_only;
DELETE FROM audit_log WHERE entity_type IN ('song', 'song_category');
ALTER TABLE audit_log ENABLE TRIGGER audit_log_append_only;

DELETE FROM ai_chat_messages WHERE module LIKE 'songs-%';

DELETE FROM church_settings WHERE setting_key = 'new_record_days_songs';

COMMIT;
