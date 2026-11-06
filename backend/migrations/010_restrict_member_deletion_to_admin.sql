-- Remove delete_members permission from pastor and secretary roles
-- Only admin should be able to permanently delete members

DELETE FROM role_permissions
WHERE role_id IN (SELECT id FROM roles WHERE name IN ('pastor', 'secretary'))
AND permission_id = (SELECT id FROM permissions WHERE name = 'delete_members');

-- Verify: Only admin should have delete_members now
