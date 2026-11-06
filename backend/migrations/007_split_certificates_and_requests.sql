-- Split certificates table into certificate_requests and certificates
-- This separates the request/approval workflow from the issued certificates

-- Step 1: Rename current certificates table to certificate_requests
ALTER TABLE certificates RENAME TO certificate_requests;

-- Step 2: Rename sequence
ALTER SEQUENCE certificates_id_seq RENAME TO certificate_requests_id_seq;

-- Step 3: Rename primary key constraint
ALTER TABLE certificate_requests RENAME CONSTRAINT certificates_pkey TO certificate_requests_pkey;

-- Step 4: Rename foreign key constraints
ALTER TABLE certificate_requests RENAME CONSTRAINT certificates_member_id_fkey TO certificate_requests_member_id_fkey;
ALTER TABLE certificate_requests RENAME CONSTRAINT certificates_requested_by_fkey TO certificate_requests_requested_by_fkey;
ALTER TABLE certificate_requests RENAME CONSTRAINT certificates_approved_by_fkey TO certificate_requests_approved_by_fkey;

-- Step 5: Rename check constraints
ALTER TABLE certificate_requests RENAME CONSTRAINT certificates_status_check TO certificate_requests_status_check;
ALTER TABLE certificate_requests RENAME CONSTRAINT certificates_member_method_check TO certificate_requests_member_method_check;

-- Step 6: Rename indexes
-- Note: Primary key index was already renamed in step 3
ALTER INDEX idx_certificates_member RENAME TO idx_certificate_requests_member;
ALTER INDEX idx_certificates_member_name RENAME TO idx_certificate_requests_member_name;
ALTER INDEX idx_certificates_status RENAME TO idx_certificate_requests_status;
ALTER INDEX idx_certificates_type RENAME TO idx_certificate_requests_type;

-- Step 7: Add rejection_reason column to certificate_requests
ALTER TABLE certificate_requests
ADD COLUMN rejection_reason TEXT;

-- Step 8: Update status constraint to include 'rejected'
ALTER TABLE certificate_requests DROP CONSTRAINT certificate_requests_status_check;
ALTER TABLE certificate_requests ADD CONSTRAINT certificate_requests_status_check
  CHECK (status IN ('pending', 'approved', 'rejected', 'issued'));

-- Step 9: Remove file_path, issued_at from certificate_requests (will be in certificates table)
-- But first, create the certificates table and migrate issued certificates

-- Step 10: Create new certificates table (for issued certificates only)
CREATE TABLE certificates (
  id SERIAL PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES certificate_requests(id) ON DELETE CASCADE,
  file_path VARCHAR(500) NOT NULL,
  certificate_number VARCHAR(50),
  issued_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  issued_by INTEGER REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_certificates_request_id ON certificates(request_id);
CREATE INDEX idx_certificates_number ON certificates(certificate_number);
CREATE INDEX idx_certificates_issued_at ON certificates(issued_at);

-- Step 11: Migrate existing issued certificates to new certificates table
INSERT INTO certificates (request_id, file_path, issued_at, issued_by)
SELECT
  id as request_id,
  file_path,
  COALESCE(issued_at, CURRENT_TIMESTAMP) as issued_at,
  approved_by as issued_by
FROM certificate_requests
WHERE status = 'issued' AND file_path IS NOT NULL;

-- Step 12: Remove file_path and issued_at from certificate_requests (no longer needed there)
ALTER TABLE certificate_requests DROP COLUMN file_path;
ALTER TABLE certificate_requests DROP COLUMN issued_at;

-- Step 13: Add comments for documentation
COMMENT ON TABLE certificate_requests IS 'Stores certificate requests from members, tracks approval/rejection workflow';
COMMENT ON TABLE certificates IS 'Stores issued certificates with file paths and certificate numbers';
COMMENT ON COLUMN certificate_requests.status IS 'Request status: pending (awaiting approval), approved (approved but not yet issued), rejected (denied), issued (certificate generated)';
COMMENT ON COLUMN certificate_requests.rejection_reason IS 'Reason for rejection if status is rejected';
COMMENT ON COLUMN certificate_requests.notes IS 'JSON data with request-specific information (e.g., transferToChurch, schoolName, grades)';
COMMENT ON COLUMN certificates.certificate_number IS 'Unique certificate number (e.g., Nr. 11 din 09.02.2025)';
