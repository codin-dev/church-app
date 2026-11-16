-- An account activated online waits for approval before it can log in.
-- Accounts that exist already, and accounts created from the dashboard, stay approved.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS approval_status VARCHAR(10) NOT NULL DEFAULT 'approved'
    CHECK (approval_status IN ('pending', 'approved')),
  -- How the claimant proved the contact, and which contact: what the approver compares with the member file
  ADD COLUMN IF NOT EXISTS claim_channel VARCHAR(10) NULL CHECK (claim_channel IN ('email', 'phone')),
  ADD COLUMN IF NOT EXISTS claim_contact VARCHAR(254) NULL,
  ADD COLUMN IF NOT EXISTS claim_requested_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_users_pending_claims
  ON users (claim_requested_at) WHERE approval_status = 'pending';

INSERT INTO permissions (name, description, resource, action, created_at)
VALUES ('approve_account_claims', 'Aprobă cererile de activare a contului', 'account_claims', 'approve', NOW())
ON CONFLICT (name) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name IN ('admin', 'secretary', 'pastor')
AND p.name = 'approve_account_claims'
ON CONFLICT (role_id, permission_id) DO NOTHING;
