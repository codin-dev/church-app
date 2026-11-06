-- The document registry (065) owns numbering now; 065 already seeded the current
-- year from this counter and no code reads it any more.
DELETE FROM church_settings WHERE setting_key = 'certificate_counter';
