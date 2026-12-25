BEGIN;

ALTER TABLE healthcare.notification_lifecycle_journal
  ADD COLUMN IF NOT EXISTS published_at timestamptz,
  ADD COLUMN IF NOT EXISTS lease_token text,
  ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS publish_attempts integer NOT NULL DEFAULT 0 CHECK (publish_attempts >= 0);

CREATE INDEX IF NOT EXISTS notification_lifecycle_pending_idx
  ON healthcare.notification_lifecycle_journal (created_at, event_id)
  WHERE published_at IS NULL;

COMMIT;
