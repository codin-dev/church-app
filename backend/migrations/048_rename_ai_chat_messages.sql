-- Rename table
ALTER TABLE schedule_ai_messages RENAME TO ai_chat_messages;

-- Add new columns
ALTER TABLE ai_chat_messages ADD COLUMN module VARCHAR(50);
ALTER TABLE ai_chat_messages ADD COLUMN context_id VARCHAR(100);

-- Migrate existing data (schedule_id -> module + context_id)
UPDATE ai_chat_messages SET module = 'schedules', context_id = schedule_id::text;

-- Make module NOT NULL after data migration
ALTER TABLE ai_chat_messages ALTER COLUMN module SET NOT NULL;

-- Drop old FK and column
ALTER TABLE ai_chat_messages DROP CONSTRAINT IF EXISTS schedule_ai_messages_schedule_id_fkey;
ALTER TABLE ai_chat_messages DROP COLUMN schedule_id;

-- New indexes (drop old ones first)
DROP INDEX IF EXISTS idx_schedule_ai_messages_schedule;
DROP INDEX IF EXISTS idx_schedule_ai_messages_created;
CREATE INDEX idx_ai_chat_messages_lookup ON ai_chat_messages (module, context_id);
CREATE INDEX idx_ai_chat_messages_created ON ai_chat_messages (created_at);
