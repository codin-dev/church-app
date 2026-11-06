-- Web push notifications: one row per browser/device that allowed notifications

CREATE TABLE IF NOT EXISTS push_subscriptions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);

-- Bulk messages from Communication can now also be sent as push notifications
ALTER TABLE communication_logs DROP CONSTRAINT IF EXISTS communication_logs_message_type_check;
ALTER TABLE communication_logs
    ADD CONSTRAINT communication_logs_message_type_check
    CHECK (message_type IN ('email', 'sms', 'push'));
