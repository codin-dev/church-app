-- Add new permissions for dashboard access
INSERT INTO permissions (name, description, resource, action) VALUES
  ('view_dashboard', 'Vizualizare dashboard și statistici', 'dashboard', 'view')
ON CONFLICT (name) DO NOTHING;

-- Update secretary role permissions: add delete_members and issue_certificates
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'secretary'
AND p.name IN ('delete_members', 'issue_certificates')
ON CONFLICT DO NOTHING;

-- Grant view_dashboard to admin, pastor, and secretary
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE p.name = 'view_dashboard'
AND r.name IN ('admin', 'pastor', 'secretary')
ON CONFLICT DO NOTHING;

-- Note: Certificate viewing logic will be handled in application layer:
-- - Regular members can only view their own certificates
-- - Admin/pastor/secretary can view all certificates
-- This is enforced in the CertificateService, not via permissions
