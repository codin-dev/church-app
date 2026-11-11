-- Keys the backend makes for itself at first start (e.g. the VAPID pair for web push), so a fresh install
-- needs no key pair from the operator. Secret values are stored encrypted. No audit trigger on purpose.
CREATE TABLE app_keys (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
