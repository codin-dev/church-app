-- Migration 020: Create events table for tracking church events
-- Created: 2025-10-13
-- Description: Registry for baptisms, blessings, weddings, ordinations, and funerals

-- Create events table
CREATE TABLE IF NOT EXISTS events (
  id SERIAL PRIMARY KEY,
  event_type VARCHAR(20) NOT NULL CHECK (event_type IN ('baptism', 'blessing', 'wedding', 'ordination', 'funeral')),
  event_date DATE NOT NULL,
  description TEXT,

  -- Botez (Baptism) fields
  baptism_names TEXT,
  baptism_count INTEGER,

  -- Binecuvântare (Blessing) fields
  blessing_parents_names VARCHAR(255),
  blessing_child_name VARCHAR(100),
  blessing_child_birthdate DATE,

  -- Nuntă (Wedding) fields
  wedding_bride_name VARCHAR(100),
  wedding_groom_name VARCHAR(100),

  -- Ordinare (Ordination) fields
  ordination_person_name VARCHAR(100),
  ordination_role VARCHAR(50), -- diacon, prezbiter, pastor

  -- Înmormântare (Funeral) fields
  funeral_deceased_name VARCHAR(100),

  -- Common fields
  officiating_ministers TEXT, -- slujitori care au oficiat (all events)

  -- Audit fields
  created_by INTEGER REFERENCES users(id),
  updated_by INTEGER REFERENCES users(id),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes for filtering
CREATE INDEX idx_events_type ON events(event_type);
CREATE INDEX idx_events_date ON events(event_date);
CREATE INDEX idx_events_year ON events(EXTRACT(YEAR FROM event_date));

-- Add event management permissions
INSERT INTO permissions (name, description, resource, action) VALUES
  ('view_events', 'View church events registry', 'events', 'view'),
  ('manage_events', 'Create, edit, and delete church events', 'events', 'manage')
ON CONFLICT (name) DO NOTHING;

-- Assign permissions to admin, pastor, secretary roles
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name IN ('admin', 'pastor', 'secretary')
  AND p.name IN ('view_events', 'manage_events')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Add comment
COMMENT ON TABLE events IS 'Registry of church events (baptisms, blessings, weddings, ordinations, funerals)';
