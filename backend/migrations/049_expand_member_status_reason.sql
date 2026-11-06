-- Status reasons are entered as free-form text in the member status dialog.
ALTER TABLE members
  ALTER COLUMN reason_for_leaving TYPE TEXT;
