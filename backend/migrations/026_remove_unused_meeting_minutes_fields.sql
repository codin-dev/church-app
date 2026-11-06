-- Migration 026: Remove unused fields from meeting minutes
-- Description: Remove next_meeting_date from meeting_minutes and deadline from meeting_topics
-- Author: Claude Code
-- Date: 2025-10-22

-- Remove next_meeting_date from meeting_minutes table
ALTER TABLE meeting_minutes DROP COLUMN IF EXISTS next_meeting_date;

-- Remove deadline from meeting_topics table
ALTER TABLE meeting_topics DROP COLUMN IF EXISTS deadline;
ALTER TABLE meeting_topics DROP COLUMN IF EXISTS notes;
