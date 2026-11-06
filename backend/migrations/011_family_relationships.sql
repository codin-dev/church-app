-- Add head_of_household_id to families table
ALTER TABLE families
ADD COLUMN head_of_household_id INTEGER REFERENCES members(id) ON DELETE SET NULL;

CREATE INDEX idx_families_head_of_household ON families(head_of_household_id);

-- Family relationships table
-- This table stores relationships between family members
-- Relationship types: 'spouse', 'parent', 'child'
CREATE TABLE family_relationships (
  id SERIAL PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  relationship_type VARCHAR(20) NOT NULL CHECK (relationship_type IN ('spouse', 'parent', 'child')),

  -- For spouse: reference to the other spouse (if they are a member)
  -- For parent/child: reference to the parent or child member
  related_member_id INTEGER REFERENCES members(id) ON DELETE CASCADE,

  -- For non-member spouse: store their information
  non_member_spouse_name VARCHAR(255),
  non_member_spouse_is_alive BOOLEAN DEFAULT true,

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  -- Ensure a member can only have one relationship of each type per family
  UNIQUE(family_id, member_id, relationship_type, related_member_id)
);

CREATE INDEX idx_family_relationships_family ON family_relationships(family_id);
CREATE INDEX idx_family_relationships_member ON family_relationships(member_id);
CREATE INDEX idx_family_relationships_type ON family_relationships(relationship_type);
CREATE INDEX idx_family_relationships_related_member ON family_relationships(related_member_id);

-- Update existing families to set head_of_household_id
-- Set the first registered member as head of household
UPDATE families f
SET head_of_household_id = (
  SELECT m.id
  FROM members m
  WHERE m.family_id = f.id
    AND m.deleted = false
    AND m.is_registered_member = true
  ORDER BY
    CASE WHEN m.gender = 'M' THEN 1 ELSE 2 END, -- Prefer male members
    m.created_at ASC
  LIMIT 1
)
WHERE head_of_household_id IS NULL;

-- For families without registered members, set first member as head
UPDATE families f
SET head_of_household_id = (
  SELECT m.id
  FROM members m
  WHERE m.family_id = f.id
    AND m.deleted = false
  ORDER BY m.created_at ASC
  LIMIT 1
)
WHERE head_of_household_id IS NULL;
