BEGIN;

CREATE TABLE IF NOT EXISTS healthcare.notification_lifecycle_inbox (
  event_id text PRIMARY KEY CHECK (event_id ~ '^[a-f0-9]{64}$'),
  source_topic text NOT NULL CHECK (source_topic = 'healthcare.notification.lifecycle'),
  source_partition integer NOT NULL CHECK (source_partition >= 0),
  source_offset bigint NOT NULL CHECK (source_offset >= 0),
  payload jsonb NOT NULL
    CHECK (COALESCE(payload->>'isSimulated' = 'true', false))
    CHECK (COALESCE(payload->>'eventId' = event_id, false)),
  received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_topic, source_partition, source_offset)
);

COMMIT;
