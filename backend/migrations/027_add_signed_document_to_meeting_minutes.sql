-- Add signed_document_path column to meeting_minutes table
-- This will store the path to the signed PDF or image after printing and signing

ALTER TABLE meeting_minutes
ADD COLUMN signed_document_path VARCHAR(500),
ADD COLUMN signed_document_uploaded_at TIMESTAMP,
ADD COLUMN signed_document_uploaded_by INTEGER REFERENCES users(id);

COMMENT ON COLUMN meeting_minutes.signed_document_path IS 'Path to the signed document (PDF or image) after physical signing';
COMMENT ON COLUMN meeting_minutes.signed_document_uploaded_at IS 'Timestamp when the signed document was uploaded';
COMMENT ON COLUMN meeting_minutes.signed_document_uploaded_by IS 'User who uploaded the signed document';
