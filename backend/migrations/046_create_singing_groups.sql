-- Migration: Create singing groups module tables

-- Trupele de cantari
CREATE TABLE IF NOT EXISTS singing_groups (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Membrii trupelor
CREATE TABLE IF NOT EXISTS singing_group_members (
  id SERIAL PRIMARY KEY,
  singing_group_id INTEGER NOT NULL REFERENCES singing_groups(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  voice_type VARCHAR(10) NOT NULL CHECK (voice_type IN ('lead', 'backup')),
  is_floating BOOLEAN DEFAULT false,
  service_restriction VARCHAR(20) CHECK (service_restriction IN ('Dimineata', 'Seara')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(singing_group_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_singing_group_members_group ON singing_group_members(singing_group_id);
CREATE INDEX IF NOT EXISTS idx_singing_group_members_member ON singing_group_members(member_id);

-- Programarile generate
CREATE TABLE IF NOT EXISTS singing_group_schedules (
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

CREATE INDEX IF NOT EXISTS idx_singing_group_schedules_status ON singing_group_schedules(status);
CREATE INDEX IF NOT EXISTS idx_singing_group_schedules_dates ON singing_group_schedules(start_date, end_date);

-- Sloturile (o trupa per serviciu per data)
CREATE TABLE IF NOT EXISTS singing_group_slots (
  id SERIAL PRIMARY KEY,
  schedule_id INTEGER NOT NULL REFERENCES singing_group_schedules(id) ON DELETE CASCADE,
  slot_date DATE NOT NULL,
  service_label VARCHAR(100) NOT NULL,
  singing_group_id INTEGER NOT NULL REFERENCES singing_groups(id),
  slot_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(schedule_id, slot_date, service_label)
);

CREATE INDEX IF NOT EXISTS idx_singing_group_slots_schedule ON singing_group_slots(schedule_id);
CREATE INDEX IF NOT EXISTS idx_singing_group_slots_date ON singing_group_slots(slot_date);

-- Inlocuiri punctuale (overrides)
CREATE TABLE IF NOT EXISTS singing_group_slot_overrides (
  id SERIAL PRIMARY KEY,
  slot_id INTEGER NOT NULL REFERENCES singing_group_slots(id) ON DELETE CASCADE,
  original_member_id INTEGER NOT NULL REFERENCES members(id),
  replacement_member_id INTEGER REFERENCES members(id),
  reason TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(slot_id, original_member_id)
);

CREATE INDEX IF NOT EXISTS idx_singing_group_slot_overrides_slot ON singing_group_slot_overrides(slot_id);

-- Mesaje AI chat pentru programarile de cantari
CREATE TABLE IF NOT EXISTS singing_group_ai_messages (
  id SERIAL PRIMARY KEY,
  schedule_id INTEGER NOT NULL REFERENCES singing_group_schedules(id) ON DELETE CASCADE,
  role VARCHAR(20) NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_singing_group_ai_messages_schedule ON singing_group_ai_messages(schedule_id);

-- Permisiune noua
INSERT INTO permissions (name, description, resource, action) VALUES
  ('manage_singing_groups', 'Gestionare trupe de cantari si programari', 'singing_groups', 'manage')
ON CONFLICT (name) DO NOTHING;

-- Acorda permisiunea la rolurile admin si pastor
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name IN ('admin', 'pastor')
  AND p.name = 'manage_singing_groups'
ON CONFLICT DO NOTHING;
