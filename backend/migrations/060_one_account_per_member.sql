-- One account per person: a member can be linked to at most one user, whichever contact
-- (email or phone) the account was activated with. If older data already links a member
-- to several users, the index is not created and the duplicates are listed for an
-- administrator to merge; the application checks still block new duplicates.
DO $$
DECLARE
  duplicates TEXT;
BEGIN
  SELECT STRING_AGG(member_id::TEXT, ', ')
  INTO duplicates
  FROM (
    SELECT member_id FROM users WHERE member_id IS NOT NULL
    GROUP BY member_id HAVING COUNT(*) > 1
  ) d;

  IF duplicates IS NULL THEN
    CREATE UNIQUE INDEX IF NOT EXISTS users_member_id_unique
      ON users (member_id) WHERE member_id IS NOT NULL;
  ELSE
    RAISE WARNING 'users_member_id_unique not created; members with several accounts: %', duplicates;
  END IF;
END $$;
