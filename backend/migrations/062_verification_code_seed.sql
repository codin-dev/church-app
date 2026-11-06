-- code_seed: random and never sent to the client; the code is derived from it with the server
--   secret, so knowing a challenge id (which the client gets) says nothing about its code.
-- delivered_count: messages actually sent, for the hourly SMS budget only. Limits that change
--   the response count requests (send_count), which are the same for members and non-members.
-- Separate from 061 so a database that already ran 061 gets these columns too.
ALTER TABLE certificate_request_verifications
  ADD COLUMN IF NOT EXISTS code_seed CHAR(64),
  ADD COLUMN IF NOT EXISTS delivered_count INTEGER NOT NULL DEFAULT 0;
