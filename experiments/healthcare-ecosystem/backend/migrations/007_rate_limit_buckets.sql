CREATE TABLE platform.rate_limit_bucket (
  key_hash bytea NOT NULL,
  window_started_at timestamptz NOT NULL,
  attempt_count integer NOT NULL CHECK (attempt_count > 0),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (key_hash, window_started_at),
  CHECK (octet_length(key_hash) = 32),
  CHECK (expires_at > window_started_at)
);

CREATE INDEX rate_limit_bucket_expiry
  ON platform.rate_limit_bucket(expires_at);
