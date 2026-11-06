-- Migration 021: Create committees tables
-- Created: 2025-10-13
-- Description: Church committee management with versioning and member tracking

-- Create committees table
CREATE TABLE IF NOT EXISTS committees (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL, -- e.g., "Februarie 2022 - Octombrie 2024"
  version INTEGER NOT NULL DEFAULT 1,
  start_date DATE NOT NULL,
  end_date DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'archived')),
  election_date DATE,
  parent_committee_id INTEGER REFERENCES committees(id) ON DELETE SET NULL,
  notes TEXT,

  -- Audit fields
  created_by INTEGER REFERENCES users(id),
  updated_by INTEGER REFERENCES users(id),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create committee_members table
CREATE TABLE IF NOT EXISTS committee_members (
  id SERIAL PRIMARY KEY,
  committee_id INTEGER NOT NULL REFERENCES committees(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  role VARCHAR(50) NOT NULL CHECK (role IN ('pastor', 'conducator', 'secretar', 'casier', 'cenzor', 'membru')),

  -- Audit fields
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  -- Ensure unique member per committee
  UNIQUE(committee_id, member_id)
);

-- Create committee_history table for tracking changes
CREATE TABLE IF NOT EXISTS committee_history (
  id SERIAL PRIMARY KEY,
  committee_id INTEGER NOT NULL REFERENCES committees(id) ON DELETE CASCADE,
  action_type VARCHAR(50) NOT NULL, -- 'created', 'member_added', 'member_removed', 'role_changed', 'status_changed', 'version_created'
  description TEXT NOT NULL,
  changed_by INTEGER REFERENCES users(id),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes
CREATE INDEX idx_committees_status ON committees(status);
CREATE INDEX idx_committees_start_date ON committees(start_date);
CREATE INDEX idx_committees_parent ON committees(parent_committee_id);
CREATE INDEX idx_committee_members_committee ON committee_members(committee_id);
CREATE INDEX idx_committee_members_member ON committee_members(member_id);
CREATE INDEX idx_committee_history_committee ON committee_history(committee_id);

-- Create unique constraint to ensure only one active committee at a time
CREATE UNIQUE INDEX idx_committees_single_active ON committees(status) WHERE status = 'active';

-- Add mandate_years setting to church_settings
INSERT INTO church_settings (setting_key, setting_value, updated_at) VALUES
  ('mandate_years', '4', CURRENT_TIMESTAMP)
ON CONFLICT (setting_key) DO NOTHING;

-- Add committee management permissions
INSERT INTO permissions (name, description, resource, action) VALUES
  ('view_committees', 'View church committees', 'committees', 'view'),
  ('view_committees_history', 'View committee history', 'committees', 'view_history'),
  ('manage_committees', 'Create, edit, and delete committees', 'committees', 'manage')
ON CONFLICT (name) DO NOTHING;

-- Assign permissions to roles
-- All members can view active committee
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'member'
  AND p.name = 'view_committees'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Admin, pastor, secretary can view history and manage
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name IN ('admin', 'pastor', 'secretary')
  AND p.name IN ('view_committees', 'view_committees_history', 'manage_committees')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Add comments
COMMENT ON TABLE committees IS 'Church committee with versioning support';
COMMENT ON TABLE committee_members IS 'Members assigned to committees with their roles';
COMMENT ON TABLE committee_history IS 'Audit trail of committee changes';
COMMENT ON COLUMN committees.name IS 'Committee period name (e.g., "Februarie 2022 - Octombrie 2024")';
COMMENT ON COLUMN committees.version IS 'Sequential version number';
COMMENT ON COLUMN committees.parent_committee_id IS 'Link to previous committee version';
COMMENT ON COLUMN committee_members.role IS 'Member role: pastor, conducator, secretar, casier, cenzor, membru';
