-- Confidential letters: who opened or downloaded each one, and how the access to them changed. Both are shown only
-- to pastors (Scrisori → Cine vede scrisorile confidențiale, and the letter's page); the app never deletes them.

CREATE TABLE confidential_letter_reads (
  id SERIAL PRIMARY KEY,
  letter_id INTEGER NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(10) NOT NULL CHECK (action IN ('opened', 'downloaded')),
  -- The member the letter is addressed to, reading it from Documentele mele
  is_recipient BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_confidential_letter_reads_letter ON confidential_letter_reads (letter_id, created_at DESC);

CREATE TABLE confidential_access_log (
  id SERIAL PRIMARY KEY,
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(20) NOT NULL CHECK (action IN ('reader_added', 'reader_removed', 'type_marked', 'type_unmarked')),
  target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  letter_type_id INTEGER REFERENCES letter_types(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_confidential_access_log_created ON confidential_access_log (created_at DESC);
