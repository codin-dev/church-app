CREATE TABLE personal_unavailabilities (
  id serial PRIMARY KEY,
  member_id integer NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date AND end_date - start_date <= 365),
  UNIQUE (member_id, start_date, end_date)
);

CREATE TABLE schedule_coordinators (
  kind text PRIMARY KEY CHECK (kind IN ('singing', 'preaching')),
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE
);
