-- Add manage_documents permission (if not exists)
INSERT INTO permissions (name, description, resource, action)
VALUES ('manage_documents', 'Gestionare documente', 'documents', 'manage')
ON CONFLICT (name) DO NOTHING;

-- Assign manage_documents permission to admin role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'admin' AND p.name = 'manage_documents'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Assign manage_documents permission to pastor role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'pastor' AND p.name = 'manage_documents'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Assign manage_documents permission to secretary role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'secretary' AND p.name = 'manage_documents'
ON CONFLICT (role_id, permission_id) DO NOTHING;
