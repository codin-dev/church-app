-- Migration 020: Inventory Permissions
-- Description: Add inventory-related permissions to RBAC system

-- Add new permissions
INSERT INTO permissions (name, description, resource, action) VALUES
  ('view_inventory', 'View inventory items', 'inventory', 'read'),
  ('manage_inventory', 'Create, update and delete inventory items', 'inventory', 'manage')
ON CONFLICT (name) DO NOTHING;

-- Grant permissions to roles
-- Admin: Full access
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'admin'
  AND p.name IN ('view_inventory', 'manage_inventory')
ON CONFLICT DO NOTHING;

-- Pastor: Full access
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'pastor'
  AND p.name IN ('view_inventory', 'manage_inventory')
ON CONFLICT DO NOTHING;

-- Secretary: Full access
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'secretary'
  AND p.name IN ('view_inventory', 'manage_inventory')
ON CONFLICT DO NOTHING;

COMMENT ON TABLE inventory_items IS 'Church inventory management - tracks all church property and assets';
