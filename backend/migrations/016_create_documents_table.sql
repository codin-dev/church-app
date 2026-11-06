-- Drop old documents table if exists (from migration 003)
DROP TABLE IF EXISTS documents CASCADE;

-- Create documents table for storing member documents
CREATE TABLE documents (
  id SERIAL PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  file_name VARCHAR(500) NOT NULL,
  original_name VARCHAR(500) NOT NULL,
  file_path VARCHAR(500) NOT NULL,
  file_size INTEGER NOT NULL,
  file_type VARCHAR(100) NOT NULL,
  category VARCHAR(50) NOT NULL CHECK (category IN ('acte_identitate', 'adeverinte', 'alte_documente')),
  description TEXT,
  uploaded_by INTEGER NOT NULL REFERENCES users(id),
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes
CREATE INDEX idx_documents_member_id ON documents(member_id);
CREATE INDEX idx_documents_category ON documents(category);
CREATE INDEX idx_documents_uploaded_at ON documents(uploaded_at);

-- Add max_document_size setting to church_settings table
INSERT INTO church_settings (setting_key, setting_value)
VALUES (
  'max_document_size',
  '10485760'
) ON CONFLICT (setting_key) DO NOTHING;

-- Add comments
COMMENT ON TABLE documents IS 'Stores uploaded documents for members (confidential)';
COMMENT ON COLUMN documents.file_name IS 'Sanitized filename stored on disk';
COMMENT ON COLUMN documents.original_name IS 'Original filename as uploaded by user';
COMMENT ON COLUMN documents.file_size IS 'File size in bytes';
COMMENT ON COLUMN documents.category IS 'Document category: acte_identitate, adeverinte, alte_documente';
