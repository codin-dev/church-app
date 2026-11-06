-- Cancelling a registry number gets its own permission: the secretariat and the senior pastor
-- cancel numbers, while closing a year and setting the start number stay with manage.
INSERT INTO permissions (name, description, resource, action, created_at)
VALUES ('cancel_registry_numbers', 'Cancel numbers in the document registry', 'document_registry', 'cancel', NOW())
ON CONFLICT (name) DO NOTHING;

UPDATE permissions
SET description = 'Manage the document registry (start numbers, close years)'
WHERE name = 'manage_document_registry';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name IN ('admin', 'secretary', 'senior_pastor')
AND p.name = 'cancel_registry_numbers'
ON CONFLICT (role_id, permission_id) DO NOTHING;
