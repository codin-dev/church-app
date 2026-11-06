-- Insert default roles
INSERT INTO roles (name, description) VALUES
  ('admin', 'Administrator cu acces complet'),
  ('pastor', 'Pastor cu permisiuni extinse'),
  ('secretary', 'Secretar pentru gestiunea membrilor'),
  ('member', 'Membru obișnuit al bisericii');

-- Insert permissions
INSERT INTO permissions (name, description, resource, action) VALUES
  -- User management
  ('manage_users', 'Gestionare utilizatori', 'users', 'manage'),
  ('view_users', 'Vizualizare utilizatori', 'users', 'view'),

  -- Member management
  ('manage_members', 'Gestionare membri', 'members', 'manage'),
  ('view_members', 'Vizualizare membri', 'members', 'view'),
  ('edit_members', 'Editare membri', 'members', 'edit'),
  ('delete_members', 'Ștergere membri', 'members', 'delete'),

  -- Registration approvals
  ('approve_registrations', 'Aprobare înregistrări', 'registrations', 'approve'),
  ('view_registrations', 'Vizualizare cereri înregistrare', 'registrations', 'view'),

  -- Certificates
  ('issue_certificates', 'Emitere adeverințe', 'certificates', 'issue'),
  ('approve_certificates', 'Aprobare adeverințe', 'certificates', 'approve'),
  ('view_certificates', 'Vizualizare adeverințe', 'certificates', 'view'),

  -- Reports
  ('generate_reports', 'Generare rapoarte', 'reports', 'generate'),
  ('export_data', 'Export date', 'reports', 'export'),

  -- Communications
  ('send_bulk_messages', 'Trimitere mesaje în masă', 'communications', 'send'),

  -- Settings
  ('manage_settings', 'Gestionare setări biserică', 'settings', 'manage'),

  -- Documents
  ('manage_documents', 'Gestionare documente', 'documents', 'manage'),

  -- Roles and permissions
  ('manage_roles', 'Gestionare roluri și permisiuni', 'roles', 'manage');

-- Assign permissions to admin role (all permissions)
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'admin';

-- Assign permissions to pastor role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'pastor'
AND p.name IN (
  'view_users', 'manage_members', 'view_members', 'edit_members',
  'approve_registrations', 'view_registrations',
  'issue_certificates', 'approve_certificates', 'view_certificates',
  'generate_reports', 'export_data', 'send_bulk_messages',
  'manage_settings', 'manage_documents'
);

-- Assign permissions to secretary role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'secretary'
AND p.name IN (
  'manage_members', 'view_members', 'edit_members',
  'approve_registrations', 'view_registrations',
  'view_certificates', 'generate_reports', 'export_data',
  'manage_documents'
);

-- Assign permissions to member role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'member'
AND p.name IN ('view_certificates');
