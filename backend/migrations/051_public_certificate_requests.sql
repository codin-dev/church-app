ALTER TABLE certificate_requests
  ADD COLUMN request_source VARCHAR(20) NOT NULL DEFAULT 'member'
    CHECK (request_source IN ('member', 'public')),
  ADD COLUMN applicant_contact VARCHAR(255),
  ADD COLUMN applicant_contact_method VARCHAR(10)
    CHECK (applicant_contact_method IN ('email', 'phone')),
  ADD COLUMN privacy_notice_accepted_at TIMESTAMP,
  ADD COLUMN applicant_verified_at TIMESTAMP,
  ADD COLUMN applicant_verified_by INTEGER REFERENCES users(id);

CREATE TABLE certificate_request_verifications (
  id UUID PRIMARY KEY,
  channel VARCHAR(10) NOT NULL CHECK (channel IN ('email', 'phone')),
  contact VARCHAR(255) NOT NULL,
  contact_hash CHAR(64) NOT NULL,
  ip_hash CHAR(64) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,
  verified_at TIMESTAMP,
  verification_token_hash CHAR(64),
  consumed_at TIMESTAMP
);

CREATE INDEX idx_certificate_verifications_contact_created
  ON certificate_request_verifications (contact_hash, created_at DESC);
CREATE INDEX idx_certificate_verifications_ip_created
  ON certificate_request_verifications (ip_hash, created_at DESC);
CREATE INDEX idx_certificate_verifications_created_at
  ON certificate_request_verifications (created_at);
CREATE INDEX idx_certificate_verifications_expiry
  ON certificate_request_verifications (expires_at);
CREATE UNIQUE INDEX idx_certificate_verifications_token_hash
  ON certificate_request_verifications (verification_token_hash)
  WHERE verification_token_hash IS NOT NULL;

COMMENT ON COLUMN certificate_requests.request_source IS 'Whether the request was submitted by an authenticated member or through the public form';
COMMENT ON COLUMN certificate_requests.applicant_verified_at IS 'Staff confirmation that a public applicant is authorized to request the certificate';
