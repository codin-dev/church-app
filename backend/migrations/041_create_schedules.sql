-- Migration: Create schedule module tables
-- Scheduling system for preaching and exhortation assignments

-- Schedule role types (extensible, linked to ministry_roles)
CREATE TABLE IF NOT EXISTS schedule_role_types (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  ministry_role_id INTEGER REFERENCES ministry_roles(id),
  default_count INTEGER DEFAULT 1,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed default role types linked to ministry roles
INSERT INTO schedule_role_types (name, ministry_role_id, default_count, sort_order)
SELECT 'Indemn', mr.id, 3, 1
FROM ministry_roles mr WHERE mr.name = 'Indemn'
ON CONFLICT DO NOTHING;

INSERT INTO schedule_role_types (name, ministry_role_id, default_count, sort_order)
SELECT 'Predică', mr.id, 1, 2
FROM ministry_roles mr WHERE mr.name = 'Predică'
ON CONFLICT DO NOTHING;

-- Schedules (main table)
CREATE TABLE IF NOT EXISTS schedules (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  config JSONB NOT NULL DEFAULT '{}',
  status VARCHAR(20) DEFAULT 'draft',
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_schedules_status ON schedules(status);
CREATE INDEX IF NOT EXISTS idx_schedules_dates ON schedules(start_date, end_date);

-- Schedule slots (individual assignments)
CREATE TABLE IF NOT EXISTS schedule_slots (
  id SERIAL PRIMARY KEY,
  schedule_id INTEGER NOT NULL REFERENCES schedules(id) ON DELETE CASCADE,
  slot_date DATE NOT NULL,
  service_label VARCHAR(100) NOT NULL,
  role_type_id INTEGER NOT NULL REFERENCES schedule_role_types(id),
  member_id INTEGER REFERENCES members(id),
  slot_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_schedule_slots_schedule ON schedule_slots(schedule_id);
CREATE INDEX IF NOT EXISTS idx_schedule_slots_date ON schedule_slots(slot_date);
CREATE INDEX IF NOT EXISTS idx_schedule_slots_member ON schedule_slots(member_id);

-- Member unavailabilities (persistent, reusable)
CREATE TABLE IF NOT EXISTS member_unavailabilities (
  id SERIAL PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  unavailable_date DATE NOT NULL,
  reason VARCHAR(255),
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(member_id, unavailable_date)
);

CREATE INDEX IF NOT EXISTS idx_member_unavailabilities_member ON member_unavailabilities(member_id);
CREATE INDEX IF NOT EXISTS idx_member_unavailabilities_date ON member_unavailabilities(unavailable_date);

-- Permission for schedule management
INSERT INTO permissions (name, description, resource, action) VALUES
  ('manage_schedules', 'Create, edit, delete and approve schedules', 'schedules', 'manage')
ON CONFLICT (name) DO NOTHING;

-- Grant to admin and pastor roles
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r CROSS JOIN permissions p
WHERE r.name IN ('admin', 'pastor')
  AND p.name = 'manage_schedules'
ON CONFLICT (role_id, permission_id) DO NOTHING;
