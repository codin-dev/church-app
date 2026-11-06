-- Registration requests table
CREATE TABLE registration_requests (
  id SERIAL PRIMARY KEY,
  member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  status VARCHAR(20) DEFAULT 'pending' NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  first_name VARCHAR(255) NOT NULL,
  last_name VARCHAR(255) NOT NULL,
  birth_date DATE NOT NULL,
  gender CHAR(1) NOT NULL CHECK (gender IN ('M', 'F')),
  email VARCHAR(255),
  phone_number VARCHAR(50),
  marital_status CHAR(1),
  baptism_date TEXT,
  baptism_church VARCHAR(255),
  baptised_by VARCHAR(255),
  address_city VARCHAR(255),
  address_street VARCHAR(255),
  address_street_no VARCHAR(50),
  submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TIMESTAMP,
  reviewed_by INTEGER REFERENCES users(id),
  rejection_reason TEXT,
  notes TEXT
);

CREATE INDEX idx_registration_status ON registration_requests(status);
CREATE INDEX idx_registration_submitted ON registration_requests(submitted_at);

-- Certificates table
CREATE TABLE certificates (
  id SERIAL PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  certificate_type VARCHAR(50) NOT NULL,
  status VARCHAR(20) DEFAULT 'pending' NOT NULL CHECK (status IN ('pending', 'approved', 'issued')),
  requested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  requested_by INTEGER REFERENCES users(id),
  approved_at TIMESTAMP,
  approved_by INTEGER REFERENCES users(id),
  issued_at TIMESTAMP,
  file_path TEXT,
  notes TEXT
);

CREATE INDEX idx_certificates_member ON certificates(member_id);
CREATE INDEX idx_certificates_type ON certificates(certificate_type);
CREATE INDEX idx_certificates_status ON certificates(status);
