-- Migration 025: Add Meeting Minutes Permissions
-- Description: Adds permissions for managing meeting minutes (Procese Verbale)
-- Author: Claude Code
-- Date: 2025-10-21

-- ============================================================================
-- 1. Insert new permissions for meeting minutes
-- ============================================================================

INSERT INTO permissions (name, description, resource, action) VALUES
  ('manage_meeting_minutes', 'Gestionare procese verbale', 'meeting_minutes', 'manage'),
  ('view_meeting_minutes', 'Vizualizare procese verbale', 'meeting_minutes', 'view'),
  ('approve_meeting_minutes', 'Aprobare procese verbale', 'meeting_minutes', 'approve'),
  ('create_meeting_minutes', 'Creare procese verbale', 'meeting_minutes', 'create'),
  ('edit_meeting_minutes', 'Editare procese verbale', 'meeting_minutes', 'edit'),
  ('delete_meeting_minutes', 'Ștergere procese verbale', 'meeting_minutes', 'delete');

-- ============================================================================
-- 2. Assign permissions to admin role (all meeting minutes permissions)
-- ============================================================================

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'admin'
AND p.resource = 'meeting_minutes';

-- ============================================================================
-- 3. Assign permissions to pastor role
-- ============================================================================

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'pastor'
AND p.name IN (
  'manage_meeting_minutes',
  'view_meeting_minutes',
  'approve_meeting_minutes',
  'create_meeting_minutes',
  'edit_meeting_minutes',
  'delete_meeting_minutes'
);

-- ============================================================================
-- 4. Assign permissions to secretary role
-- ============================================================================

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'secretary'
AND p.name IN (
  'manage_meeting_minutes',
  'view_meeting_minutes',
  'create_meeting_minutes',
  'edit_meeting_minutes',
  'delete_meeting_minutes'
);

-- ============================================================================
-- Comments
-- ============================================================================

COMMENT ON COLUMN permissions.resource IS 'Resource types include: users, members, registrations, certificates, reports, communications, settings, documents, roles, meeting_minutes';
