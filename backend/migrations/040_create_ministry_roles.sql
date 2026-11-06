-- Migration: Create ministry roles and member-role associations
-- Ministry roles are extensible role types (e.g., 'Predică', 'Indemn')
-- Members (men only) can have multiple ministry roles

-- Ministry roles table
CREATE TABLE IF NOT EXISTS ministry_roles (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(255),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Member-role associations (many-to-many)
CREATE TABLE IF NOT EXISTS member_ministry_roles (
  id SERIAL PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  ministry_role_id INTEGER NOT NULL REFERENCES ministry_roles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(member_id, ministry_role_id)
);

CREATE INDEX IF NOT EXISTS idx_member_ministry_roles_member ON member_ministry_roles(member_id);
CREATE INDEX IF NOT EXISTS idx_member_ministry_roles_role ON member_ministry_roles(ministry_role_id);

-- Seed default roles
INSERT INTO ministry_roles (name, description) VALUES
  ('Predică', 'Poate predica în adunare'),
  ('Indemn', 'Poate da indemn de rugăciune')
ON CONFLICT (name) DO NOTHING;
