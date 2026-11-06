-- A pastor gives the right to read one confidential letter to one or more members, not a right over all of them.
-- The right still belongs to the member (075): one who makes an account later reads the letter from then on.
-- Members on the old list keep reading the confidential letters already issued.

ALTER TABLE confidential_letter_readers RENAME TO confidential_letter_readers_old;
ALTER TABLE confidential_letter_readers_old RENAME CONSTRAINT confidential_letter_readers_pkey TO confidential_letter_readers_old_pkey;

CREATE TABLE confidential_letter_readers (
  letter_id INTEGER NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  granted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (letter_id, member_id)
);

CREATE INDEX idx_confidential_letter_readers_member ON confidential_letter_readers(member_id);

INSERT INTO confidential_letter_readers (letter_id, member_id, granted_by, granted_at)
SELECT l.id, o.member_id, o.granted_by, o.granted_at
FROM confidential_letter_readers_old o
CROSS JOIN letters l
JOIN letter_types t ON t.id = l.letter_type_id AND t.is_confidential
WHERE l.status = 'issued';

DROP TABLE confidential_letter_readers_old;

-- History rows about readers name the letter too
ALTER TABLE confidential_access_log ADD COLUMN letter_id INTEGER REFERENCES letters(id) ON DELETE SET NULL;
