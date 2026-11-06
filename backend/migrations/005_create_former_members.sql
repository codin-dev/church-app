-- Create former_members table to track members who left the church
-- This preserves historical data when members leave (transfer, etc.)

CREATE TABLE IF NOT EXISTS former_members (
  id SERIAL PRIMARY KEY,

  -- Original member data snapshot
  original_member_id INTEGER NOT NULL, -- Reference to original member (for certificates, etc.)
  full_name VARCHAR(255) NOT NULL,
  email VARCHAR(255),
  phone_number VARCHAR(50),
  birth_date DATE,
  gender CHAR(1) CHECK (gender IN ('M', 'F')),

  -- Address snapshot
  address_city VARCHAR(255),
  address_street VARCHAR(255),
  address_street_no VARCHAR(50),
  address_block_no VARCHAR(50),
  address_stairway VARCHAR(50),
  address_floor INTEGER,
  address_appartment_no INTEGER,

  -- Membership info
  member_since DATE,
  member_method CHAR(1) CHECK (member_method IN ('B', 'T')), -- Baptism or Transfer
  baptism_date DATE,
  baptism_church VARCHAR(255),
  baptised_by VARCHAR(255),

  -- Why they left
  reason_for_leaving VARCHAR(50) NOT NULL CHECK (reason_for_leaving IN ('transfer', 'manual', 'deceased', 'other')),
  transfer_to_church VARCHAR(255), -- If transfer, which church
  notes TEXT,

  -- Metadata
  left_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  moved_by INTEGER REFERENCES users(id), -- Who marked them as former member
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  -- Index for faster lookups
  CONSTRAINT fk_original_member FOREIGN KEY (original_member_id) REFERENCES members(id)
);

-- Indexes for performance
CREATE INDEX idx_former_members_original_id ON former_members(original_member_id);
CREATE INDEX idx_former_members_left_date ON former_members(left_date);
CREATE INDEX idx_former_members_reason ON former_members(reason_for_leaving);
CREATE INDEX idx_former_members_name ON former_members(full_name);

-- Comments
COMMENT ON TABLE former_members IS 'Historical record of members who left the church';
COMMENT ON COLUMN former_members.reason_for_leaving IS 'transfer = moved to another church, manual = manually marked by admin, deceased = passed away, other = other reasons';
COMMENT ON COLUMN former_members.original_member_id IS 'Reference to original member record - preserves links to certificates and other records';
