-- Member status history: every status change (transfer, deceased, excluded, inactive, active again)
-- with the date it took effect, so a member's record can show how they came and went.

CREATE TABLE IF NOT EXISTS member_status_history (
  id                 SERIAL PRIMARY KEY,
  member_id          INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  status             VARCHAR(20) NOT NULL
                     CHECK (status IN ('active', 'transfer', 'excluded', 'deceased', 'manual')),
  effective_date     DATE NOT NULL,
  reason             TEXT,
  transfer_to_church VARCHAR(255),
  notes              TEXT,
  changed_by         INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_member_status_history_member
  ON member_status_history(member_id, effective_date DESC, id DESC);

-- A free-text reason did not fit in 50 characters
ALTER TABLE members ALTER COLUMN reason_for_leaving TYPE VARCHAR(500);

-- The members who already left get their current status as the first history entry
INSERT INTO member_status_history (member_id, status, effective_date, reason, transfer_to_church, notes, changed_by, created_at)
SELECT m.id, m.member_status, COALESCE(m.left_date, m.updated_at, now())::date,
       m.reason_for_leaving, m.transfer_to_church, m.left_notes, m.moved_by, COALESCE(m.left_date, now())
FROM members m
WHERE m.member_status <> 'active'
  AND NOT EXISTS (SELECT 1 FROM member_status_history h WHERE h.member_id = m.id);
