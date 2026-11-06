-- Add projects permissions
INSERT INTO permissions (name, description, resource, action, created_at)
VALUES
    ('view_projects', 'View church projects and their contributions', 'projects', 'view', NOW()),
    ('manage_projects', 'Create and manage church projects, stages and thresholds', 'projects', 'manage', NOW()),
    ('manage_contributions', 'Record and manage project contributions', 'projects', 'manage_contributions', NOW())
ON CONFLICT (name) DO NOTHING;

-- Grant all projects permissions to admin role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'admin'
AND p.name IN ('view_projects', 'manage_projects', 'manage_contributions')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant all projects permissions to secretary role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'secretary'
AND p.name IN ('view_projects', 'manage_projects', 'manage_contributions')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant all projects permissions to pastor role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'pastor'
AND p.name IN ('view_projects', 'manage_projects', 'manage_contributions')
ON CONFLICT (role_id, permission_id) DO NOTHING;
