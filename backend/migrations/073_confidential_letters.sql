-- Confidential letters: a letter type can be marked confidential (pastoral letters). Its letters are seen only by
-- pastors (role "pastor", who also write and issue them) and by the users a pastor adds to the readers list, who
-- only read them. The admin role does not pass this check. The registry keeps their number but never their details.

ALTER TABLE letter_types ADD COLUMN is_confidential BOOLEAN NOT NULL DEFAULT FALSE;

-- Managed by pastors only (Scrisori → Cine vede scrisorile confidențiale), outside the admin-managed role system
CREATE TABLE confidential_letter_readers (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  granted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The pastoral letter to members who no longer attend is confidential
UPDATE letter_types SET is_confidential = TRUE WHERE name = 'Scrisoare de informare';

-- Registry rows of confidential letters already issued lose their details
UPDATE registry_entries e SET subject = 'Scrisoare confidențială', counterparty = NULL
FROM letters l JOIN letter_types t ON t.id = l.letter_type_id
WHERE e.source_type = 'letter' AND e.source_id = l.id AND t.is_confidential;
