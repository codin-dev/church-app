CREATE TABLE public_api_rate_limits (
  route_key VARCHAR(100) NOT NULL,
  ip_hash CHAR(64) NOT NULL,
  window_started_at TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (route_key, ip_hash)
);

CREATE INDEX idx_public_api_rate_limits_window_started
  ON public_api_rate_limits (window_started_at);
