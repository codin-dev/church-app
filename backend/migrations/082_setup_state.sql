-- State of the first-run setup wizard: one row, id = 1. The CHECK makes a second row impossible.
-- An install that already has users is complete from this moment on and never sees the wizard.
-- code_hash holds only the hash of the one-time setup code; the table has no audit trigger on purpose,
-- so the hash never reaches the audit log.
CREATE TABLE setup_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  code_hash TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  steps JSONB NOT NULL DEFAULT '{}'::jsonb,
  template_key TEXT,
  legal_acknowledged_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

INSERT INTO setup_state (id, completed_at)
VALUES (1, CASE WHEN EXISTS (SELECT 1 FROM users) THEN NOW() END);
