-- Pastors' shared agenda: upcoming events the pastors tell each other about (weddings, funerals, visits, meetings).
-- Not the events registry (020), which records ministry acts after they happen.

CREATE TABLE agenda_events (
  id SERIAL PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  category VARCHAR(20) NOT NULL DEFAULT 'other'
    CHECK (category IN ('wedding', 'funeral', 'baptism', 'blessing', 'visit', 'meeting', 'service', 'other')),
  event_date DATE NOT NULL,
  -- No start time means the whole day
  start_time TIME,
  end_time TIME,
  location VARCHAR(200),
  notes TEXT,
  -- The pastor who takes care of it, if someone does
  responsible_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  -- The day-before push went out; cleared when the date moves
  reminder_sent_at TIMESTAMPTZ,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time IS NULL OR (start_time IS NOT NULL AND end_time > start_time))
);

CREATE INDEX idx_agenda_events_date ON agenda_events(event_date);

-- Secret link a user's phone calendar subscribes to (iCal feed). One per user; a new one replaces the old.
CREATE TABLE agenda_feed_tokens (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token VARCHAR(64) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ
);

INSERT INTO permissions (name, description, resource, action) VALUES
  ('view_agenda', 'Vede agenda pastorilor', 'agenda', 'view'),
  ('manage_agenda', 'Adaugă, modifică și șterge evenimente din agenda pastorilor', 'agenda', 'manage')
ON CONFLICT (name) DO NOTHING;

-- Only pastors; anyone else is given access from the role editor.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'pastor'
  AND p.name IN ('view_agenda', 'manage_agenda')
ON CONFLICT (role_id, permission_id) DO NOTHING;
