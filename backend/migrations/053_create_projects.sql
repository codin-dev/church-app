-- Church fundraising projects: projects, stages, thresholds, contributions

CREATE TABLE IF NOT EXISTS projects (
    id SERIAL PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    slug VARCHAR(120) UNIQUE NOT NULL,
    description TEXT,
    visibility VARCHAR(20) NOT NULL DEFAULT 'draft'
        CHECK (visibility IN ('draft', 'members', 'public')),
    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'archived')),
    contribution_info TEXT,
    created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS project_stages (
    id SERIAL PRIMARY KEY,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT,
    target_mode VARCHAR(10) NOT NULL DEFAULT 'fixed'
        CHECK (target_mode IN ('fixed', 'open', 'none')),
    target_amount NUMERIC(12,2),
    auto_thresholds BOOLEAN NOT NULL DEFAULT TRUE,
    display_style VARCHAR(10) NOT NULL DEFAULT 'bar'
        CHECK (display_style IN ('bar', 'bricks')),
    brick_value NUMERIC(12,2),
    status VARCHAR(12) NOT NULL DEFAULT 'planned'
        CHECK (status IN ('planned', 'active', 'completed')),
    is_public BOOLEAN NOT NULL DEFAULT TRUE,
    completed_at DATE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT project_stages_fixed_target_check
        CHECK (target_mode <> 'fixed' OR COALESCE(target_amount, 0) > 0),
    CONSTRAINT project_stages_bricks_value_check
        CHECK (display_style <> 'bricks' OR COALESCE(brick_value, 0) > 0)
);

CREATE INDEX IF NOT EXISTS idx_project_stages_project_position
    ON project_stages (project_id, position);

CREATE TABLE IF NOT EXISTS project_stage_thresholds (
    id SERIAL PRIMARY KEY,
    stage_id INTEGER NOT NULL REFERENCES project_stages(id) ON DELETE CASCADE,
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    label VARCHAR(200) NOT NULL,
    UNIQUE (stage_id, amount)
);

CREATE TABLE IF NOT EXISTS project_contributions (
    id SERIAL PRIMARY KEY,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    stage_id INTEGER REFERENCES project_stages(id) ON DELETE SET NULL,
    kind VARCHAR(12) NOT NULL CHECK (kind IN ('individual', 'aggregate')),
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    contributed_on DATE NOT NULL,
    member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
    method VARCHAR(12) CHECK (method IN ('cash', 'transfer', 'card')),
    description VARCHAR(200),
    envelope_count INTEGER CHECK (envelope_count > 0),
    internal_note TEXT,
    created_by INTEGER REFERENCES users(id),
    updated_by INTEGER REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,
    deleted_by INTEGER REFERENCES users(id),
    CONSTRAINT project_contributions_envelope_kind_check
        CHECK (kind = 'aggregate' OR envelope_count IS NULL),
    CONSTRAINT project_contributions_individual_fields_check
        CHECK (kind = 'individual' OR (member_id IS NULL AND method IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_project_contributions_stage
    ON project_contributions (stage_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_project_contributions_project
    ON project_contributions (project_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_project_contributions_member
    ON project_contributions (member_id) WHERE deleted_at IS NULL;
