-- Migration: Create schedule AI chat history table
-- Stores persistent AI conversation messages for schedules

CREATE TABLE IF NOT EXISTS schedule_ai_messages (
  id SERIAL PRIMARY KEY,
  schedule_id INTEGER NOT NULL REFERENCES schedules(id) ON DELETE CASCADE,
  role VARCHAR(20) NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_schedule_ai_messages_schedule ON schedule_ai_messages(schedule_id);
CREATE INDEX IF NOT EXISTS idx_schedule_ai_messages_created ON schedule_ai_messages(created_at);
