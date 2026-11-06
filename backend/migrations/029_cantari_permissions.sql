-- Migration 029: Cantari Permissions
-- Description: Add permissions for song (cantari) management

-- Insert permissions for songs management
INSERT INTO permissions (name, description, resource, action) VALUES
  ('view_songs', 'View songs and transpose chords', 'songs', 'read'),
  ('manage_songs', 'Create, edit, and delete songs', 'songs', 'manage'),
  ('manage_song_categories', 'Create, edit, and delete song categories', 'song_categories', 'manage')
ON CONFLICT (name) DO NOTHING;

-- Grant song permissions to roles
-- Admin gets all permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'admin'
  AND p.name IN ('view_songs', 'manage_songs', 'manage_song_categories')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Pastor gets all song permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'pastor'
  AND p.name IN ('view_songs', 'manage_songs', 'manage_song_categories')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Secretary gets view and manage songs (but not categories)
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'secretary'
  AND p.name IN ('view_songs', 'manage_songs')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Create dedicated cantaret roles (if they don't exist)
INSERT INTO roles (name, description) VALUES
  ('cantaret_admin', 'Song administrator - full song management'),
  ('cantaret_view', 'Song viewer - can view and transpose songs')
ON CONFLICT (name) DO NOTHING;

-- Grant permissions to cantaret roles
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'cantaret_admin'
  AND p.name IN ('view_songs', 'manage_songs')
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'cantaret_view'
  AND p.name = 'view_songs'
ON CONFLICT (role_id, permission_id) DO NOTHING;
