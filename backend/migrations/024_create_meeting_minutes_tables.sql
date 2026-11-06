-- Migration 024: Create Meeting Minutes (Procese Verbale) Tables
-- Description: Tables for managing church meeting minutes with topics, participants, and approval workflow
-- Author: Claude Code
-- Date: 2025-10-21

-- ============================================================================
-- 1. Add settings for meeting minutes numbering (similar to certificate_counter)
-- ============================================================================

-- Insert meeting minutes counter (PV number)
INSERT INTO church_settings (setting_key, setting_value, updated_at)
VALUES ('meeting_minutes_counter', '0', CURRENT_TIMESTAMP)
ON CONFLICT (setting_key) DO NOTHING;

-- Insert meeting minutes year
INSERT INTO church_settings (setting_key, setting_value, updated_at)
VALUES ('meeting_minutes_year', EXTRACT(YEAR FROM NOW())::TEXT, CURRENT_TIMESTAMP)
ON CONFLICT (setting_key) DO NOTHING;

-- ============================================================================
-- 2. Create meeting_minutes table (main table for PV)
-- ============================================================================

CREATE TABLE IF NOT EXISTS meeting_minutes (
    id SERIAL PRIMARY KEY,

    -- Metadata
    meeting_number VARCHAR(50) NOT NULL UNIQUE,  -- Format: PV-12/2025
    meeting_date TIMESTAMP NOT NULL,
    location TEXT,  -- ex: "Sala de ședințe", "Online - Zoom"

    -- Meeting type
    meeting_type VARCHAR(50) NOT NULL CHECK (meeting_type IN ('committee', 'general_assembly', 'other')),
    custom_meeting_type TEXT,  -- Used when meeting_type = 'other'
    is_regular BOOLEAN DEFAULT TRUE,  -- Regular vs Intermediar

    -- Linked members (who presided and who was secretary)
    presided_by_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
    secretary_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,

    -- Open issues from previous meeting (rich text)
    open_issues TEXT,

    -- Next meeting date
    next_meeting_date DATE,

    -- Workflow status
    status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved')),

    -- Related committee (only for meeting_type = 'committee')
    committee_id INTEGER REFERENCES committees(id) ON DELETE SET NULL,

    -- Audit fields
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMP,

    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    deleted BOOLEAN DEFAULT FALSE
);

-- Indexes for meeting_minutes
CREATE INDEX IF NOT EXISTS idx_meeting_minutes_date ON meeting_minutes(meeting_date);
CREATE INDEX IF NOT EXISTS idx_meeting_minutes_type ON meeting_minutes(meeting_type);
CREATE INDEX IF NOT EXISTS idx_meeting_minutes_status ON meeting_minutes(status);
CREATE INDEX IF NOT EXISTS idx_meeting_minutes_committee ON meeting_minutes(committee_id) WHERE committee_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_meeting_minutes_created_by ON meeting_minutes(created_by);
CREATE INDEX IF NOT EXISTS idx_meeting_minutes_deleted ON meeting_minutes(deleted) WHERE deleted = FALSE;

-- Comments
COMMENT ON TABLE meeting_minutes IS 'Church meeting minutes (Procese Verbale) - main table';
COMMENT ON COLUMN meeting_minutes.meeting_number IS 'Unique meeting number (PV-12/2025)';
COMMENT ON COLUMN meeting_minutes.meeting_type IS 'Type: committee, general_assembly, or other';
COMMENT ON COLUMN meeting_minutes.is_regular IS 'TRUE for regular meetings, FALSE for intermediary';
COMMENT ON COLUMN meeting_minutes.open_issues IS 'Issues remaining from previous meeting (rich text)';
COMMENT ON COLUMN meeting_minutes.status IS 'draft = editable, approved = finalized';

-- ============================================================================
-- 3. Create meeting_participants table (many-to-many with members)
-- ============================================================================

CREATE TABLE IF NOT EXISTS meeting_participants (
    id SERIAL PRIMARY KEY,
    meeting_id INTEGER NOT NULL REFERENCES meeting_minutes(id) ON DELETE CASCADE,
    member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    present BOOLEAN DEFAULT TRUE,  -- TRUE = present, FALSE = absent

    created_at TIMESTAMP DEFAULT NOW(),

    UNIQUE(meeting_id, member_id)  -- Each member can only appear once per meeting
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_meeting_participants_meeting ON meeting_participants(meeting_id);
CREATE INDEX IF NOT EXISTS idx_meeting_participants_member ON meeting_participants(member_id);

-- Comments
COMMENT ON TABLE meeting_participants IS 'Participants (present/absent) for each meeting';
COMMENT ON COLUMN meeting_participants.present IS 'TRUE = present, FALSE = absent';

-- ============================================================================
-- 4. Create meeting_topics table (subjects discussed in meeting)
-- ============================================================================

CREATE TABLE IF NOT EXISTS meeting_topics (
    id SERIAL PRIMARY KEY,
    meeting_id INTEGER NOT NULL REFERENCES meeting_minutes(id) ON DELETE CASCADE,

    topic_order INTEGER NOT NULL,  -- Order of topics (1, 2, 3...)
    subject VARCHAR(255) NOT NULL,  -- ex: "General", "Minuta întâlnirii", "Buget 2025"
    content TEXT NOT NULL,  -- Rich text - discussions, decisions, bullet points

    -- Responsible person and deadline (optional)
    responsible_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
    deadline DATE,
    notes TEXT,  -- Additional notes about deadline/responsible (ex: "prezbițerii")

    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_meeting_topics_meeting ON meeting_topics(meeting_id);
CREATE INDEX IF NOT EXISTS idx_meeting_topics_order ON meeting_topics(meeting_id, topic_order);
CREATE INDEX IF NOT EXISTS idx_meeting_topics_responsible ON meeting_topics(responsible_member_id) WHERE responsible_member_id IS NOT NULL;

-- Comments
COMMENT ON TABLE meeting_topics IS 'Topics/subjects discussed in each meeting';
COMMENT ON COLUMN meeting_topics.topic_order IS 'Display order (1, 2, 3...) - can be reordered by user';
COMMENT ON COLUMN meeting_topics.content IS 'Rich text content with discussions and decisions';
COMMENT ON COLUMN meeting_topics.notes IS 'Additional notes for deadline/responsible field';

-- ============================================================================
-- 5. Create trigger for updated_at on meeting_minutes
-- ============================================================================

CREATE OR REPLACE FUNCTION update_meeting_minutes_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_meeting_minutes_updated_at ON meeting_minutes;
CREATE TRIGGER trigger_update_meeting_minutes_updated_at
    BEFORE UPDATE ON meeting_minutes
    FOR EACH ROW
    EXECUTE FUNCTION update_meeting_minutes_updated_at();

-- ============================================================================
-- 6. Create trigger for updated_at on meeting_topics
-- ============================================================================

CREATE OR REPLACE FUNCTION update_meeting_topics_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_meeting_topics_updated_at ON meeting_topics;
CREATE TRIGGER trigger_update_meeting_topics_updated_at
    BEFORE UPDATE ON meeting_topics
    FOR EACH ROW
    EXECUTE FUNCTION update_meeting_topics_updated_at();

-- ============================================================================
-- 7. Grant permissions
-- ============================================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON meeting_minutes TO church_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON meeting_participants TO church_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON meeting_topics TO church_user;
GRANT USAGE, SELECT ON SEQUENCE meeting_minutes_id_seq TO church_user;
GRANT USAGE, SELECT ON SEQUENCE meeting_participants_id_seq TO church_user;
GRANT USAGE, SELECT ON SEQUENCE meeting_topics_id_seq TO church_user;
