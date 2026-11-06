-- Add request_file_path to certificate_requests
-- This stores the PDF of the request itself (e.g., the transfer request document)
-- while certificates.file_path stores the issued certificate (e.g., the transfer certificate)

ALTER TABLE certificate_requests
ADD COLUMN request_file_path VARCHAR(500);

COMMENT ON COLUMN certificate_requests.request_file_path IS 'File path to the request document PDF (e.g., for transfer_request, this is the actual request document before approval)';
