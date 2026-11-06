-- Migration: user & access management
-- System roles, Romanian display names, account columns and the access audit log.

-- Roles: system flag and display name (the `name` column stays the stable technical key)
ALTER TABLE roles ADD COLUMN IF NOT EXISTS is_system BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE roles ADD COLUMN IF NOT EXISTS display_name VARCHAR(100);

UPDATE roles SET display_name = CASE name
  WHEN 'admin' THEN 'Administrator'
  WHEN 'pastor' THEN 'Pastor'
  WHEN 'secretary' THEN 'Secretar'
  WHEN 'member' THEN 'Membru'
  WHEN 'cantaret_admin' THEN 'Cântăreț – administrare'
  WHEN 'cantaret_view' THEN 'Cântăreț – vizualizare'
  ELSE name
END
WHERE display_name IS NULL;

ALTER TABLE roles ALTER COLUMN display_name SET NOT NULL;

UPDATE roles SET is_system = true WHERE name IN ('admin', 'member', 'pastor', 'secretary');

-- Users: display name (accounts without a member), last login, forced logout marker
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name VARCHAR(150);
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS sessions_revoked_at TIMESTAMPTZ;

-- Access audit log
CREATE TABLE IF NOT EXISTS access_audit_log (
  id SERIAL PRIMARY KEY,
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(50) NOT NULL,
  target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  target_role_id INTEGER REFERENCES roles(id) ON DELETE SET NULL,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_access_audit_target_user ON access_audit_log(target_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_access_audit_target_role ON access_audit_log(target_role_id);

-- view_users stays admin-only
DELETE FROM role_permissions
WHERE role_id = (SELECT id FROM roles WHERE name = 'pastor')
  AND permission_id = (SELECT id FROM permissions WHERE name = 'view_users');

-- Permission descriptions in plain Romanian, phrased as actions
UPDATE permissions AS p SET description = d.description
FROM (VALUES
  ('approve_baptism_requests', 'Aprobă sau respinge cererile de botez'),
  ('approve_certificates', 'Aprobă adeverințe'),
  ('approve_meeting_minutes', 'Aprobă procese verbale'),
  ('approve_registrations', 'Aprobă cererile de înregistrare'),
  ('create_meeting_minutes', 'Creează procese verbale'),
  ('delete_meeting_minutes', 'Șterge procese verbale'),
  ('delete_members', 'Șterge membri'),
  ('edit_meeting_minutes', 'Modifică procese verbale'),
  ('edit_members', 'Modifică datele membrilor'),
  ('export_data', 'Exportă date'),
  ('generate_reports', 'Generează rapoarte'),
  ('issue_certificates', 'Emite adeverințe'),
  ('manage_baptism_requests', 'Gestionează complet cererile de botez, inclusiv ștergerea'),
  ('manage_committees', 'Creează, modifică și șterge comitete'),
  ('manage_contributions', 'Înregistrează și modifică contribuții la proiecte'),
  ('manage_documents', 'Gestionează documentele membrilor'),
  ('manage_events', 'Creează, modifică și șterge evenimente'),
  ('manage_inventory', 'Adaugă, modifică și șterge obiecte din inventar'),
  ('manage_meeting_minutes', 'Gestionează complet procesele verbale'),
  ('manage_members', 'Adaugă și gestionează membri și familii'),
  ('manage_projects', 'Creează și gestionează proiecte, etape și praguri'),
  ('manage_roles', 'Gestionează roluri și permisiuni'),
  ('manage_schedules', 'Creează, modifică, șterge și aprobă programări'),
  ('manage_secretariat_reports', 'Generează și șterge rapoarte de secretariat'),
  ('manage_settings', 'Modifică setările bisericii'),
  ('manage_singing_groups', 'Gestionează trupele de cântări și programările lor'),
  ('manage_song_categories', 'Creează, modifică și șterge categorii de cântări'),
  ('manage_songs', 'Adaugă și modifică cântări'),
  ('manage_users', 'Gestionează utilizatori'),
  ('send_bulk_messages', 'Trimite mesaje în masă'),
  ('view_baptism_requests', 'Vede cererile de botez'),
  ('view_certificates', 'Vede adeverințele proprii'),
  ('view_committees', 'Vede comitetele bisericii'),
  ('view_committees_history', 'Vede istoricul comitetelor'),
  ('view_dashboard', 'Vede panoul cu statistici'),
  ('view_events', 'Vede registrul de evenimente'),
  ('view_inventory', 'Vede inventarul'),
  ('view_meeting_minutes', 'Vede procesele verbale'),
  ('view_members', 'Vede membrii'),
  ('view_projects', 'Vede proiectele și contribuțiile'),
  ('view_registrations', 'Vede cererile de înregistrare'),
  ('view_secretariat_reports', 'Vede rapoartele anuale de secretariat'),
  ('view_songs', 'Vede cântările și acordurile'),
  ('view_users', 'Vede utilizatorii')
) AS d(name, description)
WHERE p.name = d.name;
