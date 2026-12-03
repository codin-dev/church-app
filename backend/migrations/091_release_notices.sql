-- Release notices: the versions this install has run, and who has seen which notice

CREATE TABLE IF NOT EXISTS app_version_history (
  id               SERIAL PRIMARY KEY,
  version          TEXT NOT NULL,
  previous_version TEXT,
  started_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS release_notice_seen (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind    TEXT NOT NULL CHECK (kind IN ('update_available', 'whats_new')),
  version TEXT NOT NULL,
  seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind)
);
