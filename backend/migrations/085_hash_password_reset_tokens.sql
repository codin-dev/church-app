-- Password reset and invitation links: the table now keeps the SHA-256 of the token (hex), never the token itself.
-- Links already sent keep working: their stored value is replaced by its hash, which is what the backend now looks up.
UPDATE password_reset_tokens
SET token = encode(sha256(convert_to(token, 'UTF8')), 'hex');
