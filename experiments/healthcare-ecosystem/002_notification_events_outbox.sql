BEGIN;

CREATE TABLE IF NOT EXISTS healthcare.notification_events_outbox (
  event_id text PRIMARY KEY CHECK (event_id ~ '^[a-f0-9]{64}$'),
  idempotency_key text NOT NULL UNIQUE
    REFERENCES healthcare.notification_outbox(idempotency_key),
  event_type text NOT NULL CHECK (event_type = 'healthcare.notification.queued'),
  topic text NOT NULL CHECK (topic = 'healthcare.notifications'),
  payload jsonb NOT NULL
    CHECK (COALESCE(payload->>'isSimulated' = 'true', false))
    CHECK (COALESCE(payload->>'eventId' = event_id, false))
    CHECK (COALESCE(payload->>'eventType' = event_type, false)),
  is_simulated boolean NOT NULL DEFAULT true CHECK (is_simulated = true),
  publish_attempts integer NOT NULL DEFAULT 0 CHECK (publish_attempts >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  lease_owner text,
  lease_token text,
  lease_expires_at timestamptz,
  CHECK ((lease_owner IS NULL) = (lease_expires_at IS NULL)),
  CHECK ((lease_owner IS NULL) = (lease_token IS NULL)),
  CHECK (published_at IS NULL OR (lease_owner IS NULL AND lease_token IS NULL AND lease_expires_at IS NULL))
);

CREATE INDEX IF NOT EXISTS notification_events_outbox_pending_idx
  ON healthcare.notification_events_outbox (created_at, event_id)
  WHERE published_at IS NULL;

CREATE INDEX IF NOT EXISTS notification_events_outbox_lease_idx
  ON healthcare.notification_events_outbox (lease_expires_at)
  WHERE published_at IS NULL AND lease_expires_at IS NOT NULL;

COMMIT;
