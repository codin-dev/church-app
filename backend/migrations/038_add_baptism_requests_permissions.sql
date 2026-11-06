-- Add baptism requests permissions
INSERT INTO permissions (name, description, resource, action, created_at)
VALUES
    ('view_baptism_requests', 'View baptism requests', 'baptism_requests', 'view', NOW()),
    ('approve_baptism_requests', 'Approve or reject baptism requests', 'baptism_requests', 'approve', NOW()),
    ('manage_baptism_requests', 'Full management of baptism requests including deletion', 'baptism_requests', 'manage', NOW())
ON CONFLICT (name) DO NOTHING;

-- Grant permissions to admin role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'admin'
AND p.name IN ('view_baptism_requests', 'approve_baptism_requests', 'manage_baptism_requests')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant view and approve permissions to secretary role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'secretary'
AND p.name IN ('view_baptism_requests', 'approve_baptism_requests')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant view and approve permissions to pastor role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'pastor'
AND p.name IN ('view_baptism_requests', 'approve_baptism_requests')
ON CONFLICT (role_id, permission_id) DO NOTHING;
