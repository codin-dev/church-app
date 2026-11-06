-- Add member snapshot fields to certificates table
-- This allows certificates to retain member information even if member is deleted/modified

-- First drop member_baptism_date if it exists with wrong type
DO $$
BEGIN
  BEGIN
    ALTER TABLE certificates DROP COLUMN member_baptism_date;
  EXCEPTION
    WHEN undefined_column THEN
      NULL;
  END;
END $$;

ALTER TABLE certificates
ADD COLUMN IF NOT EXISTS member_full_name VARCHAR(255),
ADD COLUMN IF NOT EXISTS member_email VARCHAR(255),
ADD COLUMN IF NOT EXISTS member_phone_number VARCHAR(50),
ADD COLUMN IF NOT EXISTS member_birth_date DATE,
ADD COLUMN IF NOT EXISTS member_gender CHAR(1),
ADD COLUMN IF NOT EXISTS member_address_city VARCHAR(255),
ADD COLUMN IF NOT EXISTS member_address_street VARCHAR(255),
ADD COLUMN IF NOT EXISTS member_address_street_no VARCHAR(20),
ADD COLUMN IF NOT EXISTS member_address_block_no VARCHAR(20),
ADD COLUMN IF NOT EXISTS member_address_stairway VARCHAR(20),
ADD COLUMN IF NOT EXISTS member_address_floor INTEGER,
ADD COLUMN IF NOT EXISTS member_address_appartment_no INTEGER,
ADD COLUMN IF NOT EXISTS member_baptism_date TEXT,
ADD COLUMN IF NOT EXISTS member_baptism_church VARCHAR(255),
ADD COLUMN IF NOT EXISTS member_baptised_by VARCHAR(255),
ADD COLUMN IF NOT EXISTS member_since DATE,
ADD COLUMN IF NOT EXISTS member_method CHAR(1) CHECK (member_method IN ('B', 'T'));

-- Create index on member_full_name for searching
CREATE INDEX IF NOT EXISTS idx_certificates_member_name ON certificates(member_full_name);

-- Backfill existing certificates with member data
UPDATE certificates c
SET
  member_full_name = m.full_name,
  member_email = m.email,
  member_phone_number = m.phone_number,
  member_birth_date = m.birth_date,
  member_gender = m.gender,
  member_address_city = m.address_city,
  member_address_street = m.address_street,
  member_address_street_no = m.address_street_no,
  member_address_block_no = m.address_block_no,
  member_address_stairway = m.address_stairway,
  member_address_floor = m.address_floor,
  member_address_appartment_no = m.address_appartment_no,
  member_baptism_date = m.baptism_date,
  member_baptism_church = m.baptism_church,
  member_baptised_by = m.baptised_by,
  member_since = m.member_since,
  member_method = m.member_method
FROM members m
WHERE c.member_id = m.id AND c.member_full_name IS NULL;

-- Make member_full_name NOT NULL after backfill (new certificates must have this)
ALTER TABLE certificates ALTER COLUMN member_full_name SET NOT NULL;

-- Change member_id foreign key to not cascade on delete
-- This preserves certificates even if member is deleted
ALTER TABLE certificates DROP CONSTRAINT IF EXISTS certificates_member_id_fkey;
ALTER TABLE certificates ADD CONSTRAINT certificates_member_id_fkey
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL;

-- Allow member_id to be null (for deleted members)
ALTER TABLE certificates ALTER COLUMN member_id DROP NOT NULL;

COMMENT ON COLUMN certificates.member_full_name IS 'Snapshot of member full name at certificate creation time';
COMMENT ON COLUMN certificates.member_id IS 'Reference to member (can be null if member deleted)';
