-- Everything the paper "Cerere de membru" asks for, so the online request carries it too.
-- The address details and spouse fields were already sent by the form but had nowhere to go.
-- address_floor / address_appartment_no stay text here ("P", "4A"); approval copies them to
--   members only when they are whole numbers.
-- children: [{ "first_name", "last_name", "birth_date" }] — the "Tabel cu copiii familiei".
-- commitments_accepted_at / consent_accepted_at: when the applicant ticked the commitment
--   (statement of faith, statute, church rules) and the GDPR consent, in place of a signature.
ALTER TABLE registration_requests
  ADD COLUMN IF NOT EXISTS address_block_no VARCHAR(50),
  ADD COLUMN IF NOT EXISTS address_stairway VARCHAR(50),
  ADD COLUMN IF NOT EXISTS address_floor VARCHAR(20),
  ADD COLUMN IF NOT EXISTS address_appartment_no VARCHAR(20),
  ADD COLUMN IF NOT EXISTS spouse_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS spouse_religion VARCHAR(255),
  ADD COLUMN IF NOT EXISTS children JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS commitments_accepted_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS consent_accepted_at TIMESTAMP;
