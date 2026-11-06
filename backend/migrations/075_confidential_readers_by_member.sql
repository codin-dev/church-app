-- The read right on confidential letters belongs to a member, not to an account: a pastor may name any member,
-- and a member who makes an account later sees, from then on, every confidential letter already issued.
-- Readers already on the list move to their account's member; an account with no member cannot be kept.

ALTER TABLE confidential_letter_readers ADD COLUMN member_id INTEGER REFERENCES members(id) ON DELETE CASCADE;

UPDATE confidential_letter_readers r SET member_id = u.member_id FROM users u WHERE u.id = r.user_id;

-- Two accounts of the same member would now be one reader: keep the earliest grant
DELETE FROM confidential_letter_readers r
WHERE r.member_id IS NULL
   OR EXISTS (SELECT 1 FROM confidential_letter_readers o
              WHERE o.member_id = r.member_id AND (o.granted_at, o.user_id) < (r.granted_at, r.user_id));

ALTER TABLE confidential_letter_readers DROP CONSTRAINT confidential_letter_readers_pkey;
ALTER TABLE confidential_letter_readers DROP COLUMN user_id;
ALTER TABLE confidential_letter_readers ALTER COLUMN member_id SET NOT NULL;
ALTER TABLE confidential_letter_readers ADD PRIMARY KEY (member_id);

-- History rows about readers now name the member; older rows keep naming the account
ALTER TABLE confidential_access_log ADD COLUMN target_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL;
