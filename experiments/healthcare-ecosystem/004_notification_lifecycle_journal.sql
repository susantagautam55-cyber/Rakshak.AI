BEGIN;

CREATE TABLE IF NOT EXISTS healthcare.notification_lifecycle_journal (
  event_id text PRIMARY KEY CHECK (event_id ~ '^[a-f0-9]{64}$'),
  idempotency_key text NOT NULL REFERENCES healthcare.notification_outbox(idempotency_key),
  event_type text NOT NULL CHECK (event_type IN (
    'healthcare.notification.sent', 'healthcare.notification.delivered',
    'healthcare.notification.failed', 'healthcare.notification.retried',
    'healthcare.notification.cancelled'
  )),
  payload jsonb NOT NULL CHECK (COALESCE(payload->>'isSimulated' = 'true', false))
    CHECK (COALESCE(payload->>'eventId' = event_id, false))
    CHECK (COALESCE(payload->>'eventType' = event_type, false)),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notification_lifecycle_journal_key_idx
  ON healthcare.notification_lifecycle_journal (idempotency_key, created_at, event_id);

COMMIT;
