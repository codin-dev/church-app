-- A verification code can be sent again (the same code, so a message that landed in spam
-- still works): how many times it was sent and when it was last sent, for the resend cooldown
-- and the per-challenge and hourly SMS limits.
ALTER TABLE certificate_request_verifications
  ADD COLUMN IF NOT EXISTS send_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS last_sent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
