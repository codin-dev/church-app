-- Membri suplimentari adaugati manual la un slot
CREATE TABLE IF NOT EXISTS singing_group_slot_extras (
  id SERIAL PRIMARY KEY,
  slot_id INTEGER NOT NULL REFERENCES singing_group_slots(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id),
  reason TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(slot_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_singing_group_slot_extras_slot ON singing_group_slot_extras(slot_id);
