CREATE SCHEMA platform;

CREATE TABLE platform.person (
  id uuid PRIMARY KEY,
  access_status text NOT NULL DEFAULT 'active'
    CHECK (access_status IN ('active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE platform.identity_link (
  id uuid PRIMARY KEY,
  person_id uuid NOT NULL REFERENCES platform.person(id),
  issuer text NOT NULL,
  subject text NOT NULL,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'revoked')),
  UNIQUE (issuer, subject),
  UNIQUE (id, person_id)
);

CREATE TABLE platform.app_session (
  id uuid PRIMARY KEY,
  identity_link_id uuid NOT NULL,
  person_id uuid NOT NULL,
  token_hash bytea NOT NULL UNIQUE,
  csrf_token_hash bytea NOT NULL,
  created_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL,
  idle_expires_at timestamptz NOT NULL,
  absolute_expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revocation_reason text CHECK (revocation_reason IN (
    'rotated', 'logout', 'account_recovery', 'security_action'
  )),
  replaced_by_session_id uuid,
  UNIQUE (id, person_id),
  FOREIGN KEY (identity_link_id, person_id)
    REFERENCES platform.identity_link(id, person_id),
  FOREIGN KEY (replaced_by_session_id, person_id)
    REFERENCES platform.app_session(id, person_id),
  CHECK (octet_length(token_hash) = 32),
  CHECK (octet_length(csrf_token_hash) = 32),
  CHECK (last_seen_at >= created_at),
  CHECK (idle_expires_at > created_at),
  CHECK (absolute_expires_at >= idle_expires_at),
  CHECK (absolute_expires_at > created_at),
  CHECK (revoked_at IS NULL OR revoked_at >= created_at),
  CHECK (
    (revoked_at IS NULL AND revocation_reason IS NULL AND replaced_by_session_id IS NULL)
    OR
    (revoked_at IS NOT NULL AND revocation_reason IS NOT NULL)
  ),
  CHECK (
    (revocation_reason = 'rotated' AND replaced_by_session_id IS NOT NULL)
    OR
    (revocation_reason IS DISTINCT FROM 'rotated' AND replaced_by_session_id IS NULL)
  ),
  CHECK (replaced_by_session_id IS NULL OR replaced_by_session_id <> id)
);

CREATE TABLE platform.session_event (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL,
  person_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('created', 'rotated', 'revoked')),
  reason text NOT NULL CHECK (reason IN (
    'sign_in', 'rotation', 'logout', 'account_recovery', 'security_action'
  )),
  occurred_at timestamptz NOT NULL,
  replaced_by_session_id uuid,
  FOREIGN KEY (session_id, person_id)
    REFERENCES platform.app_session(id, person_id),
  FOREIGN KEY (replaced_by_session_id, person_id)
    REFERENCES platform.app_session(id, person_id),
  CHECK (
    (event_type = 'created' AND reason IN ('sign_in', 'rotation') AND replaced_by_session_id IS NULL)
    OR
    (event_type = 'rotated' AND reason = 'rotation' AND replaced_by_session_id IS NOT NULL)
    OR
    (event_type = 'revoked' AND reason IN ('logout', 'account_recovery', 'security_action') AND replaced_by_session_id IS NULL)
  )
);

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

CREATE INDEX app_session_person_recent
  ON platform.app_session(person_id, created_at DESC);
CREATE INDEX app_session_expiry
  ON platform.app_session(absolute_expires_at)
  WHERE revoked_at IS NULL;
CREATE INDEX session_event_person_history
  ON platform.session_event(person_id, occurred_at DESC);
CREATE INDEX rate_limit_bucket_expiry
  ON platform.rate_limit_bucket(expires_at);
