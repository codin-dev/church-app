-- A place for the church's stamp (L.S.) between the signatures on certificates, on by default.
ALTER TABLE certificate_templates ADD COLUMN IF NOT EXISTS show_stamp BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE certificate_templates ADD COLUMN IF NOT EXISTS default_show_stamp BOOLEAN NOT NULL DEFAULT TRUE;
