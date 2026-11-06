-- An account made for a member by someone else starts with a temporary password that person reads out.
-- has_temporary_password: set when the account is created, cleared by the next password change or reset.
-- leader_role_pending: set only when the creator was allowed to manage leaders and the member holds a
-- leading position; the Pastor role is granted when the password is changed, and the flag is cleared then.
-- Existing accounts keep false on both: nothing changes for them.
ALTER TABLE users ADD COLUMN has_temporary_password BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN leader_role_pending BOOLEAN NOT NULL DEFAULT false;
