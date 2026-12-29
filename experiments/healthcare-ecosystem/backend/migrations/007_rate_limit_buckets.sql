CREATE TABLE platform.rate_limit_bucket (
  key_hash bytea PRIMARY KEY,
  capacity integer NOT NULL CHECK (capacity > 0),
  refill_window_ms integer NOT NULL CHECK (
    refill_window_ms >= 1 AND refill_window_ms <= 86400000
  ),
  tokens_remaining numeric(18, 9) NOT NULL,
  last_refill_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CHECK (octet_length(key_hash) = 32),
  CHECK (tokens_remaining >= 0 AND tokens_remaining <= capacity),
  CHECK (expires_at > last_refill_at)
);

CREATE INDEX rate_limit_bucket_expiry
  ON platform.rate_limit_bucket(expires_at);
