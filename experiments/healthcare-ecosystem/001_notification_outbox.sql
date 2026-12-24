BEGIN;

CREATE SCHEMA IF NOT EXISTS healthcare;

CREATE TABLE IF NOT EXISTS healthcare.notification_outbox (
  idempotency_key text PRIMARY KEY,
  message_id text NOT NULL CHECK (length(btrim(message_id)) > 0),
  recipient_id text NOT NULL CHECK (length(btrim(recipient_id)) > 0),
  channel text NOT NULL CHECK (channel IN ('in_app', 'push', 'sms', 'voice')),
  priority text NOT NULL CHECK (priority IN ('routine', 'urgent', 'critical')),
  template text NOT NULL CHECK (template IN ('blood.request', 'appointment.update', 'staff.update', 'emergency.candidate')),
  delivery_state text NOT NULL DEFAULT 'queued' CHECK (delivery_state IN ('queued', 'sent', 'delivered', 'failed', 'cancelled')),
  attempt_count smallint NOT NULL DEFAULT 1 CHECK (attempt_count BETWEEN 1 AND 3),
  is_simulated boolean NOT NULL DEFAULT true CHECK (is_simulated = true),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  lease_owner text,
  lease_expires_at timestamptz,
  CHECK ((lease_owner IS NULL) = (lease_expires_at IS NULL))
);

CREATE INDEX IF NOT EXISTS notification_outbox_pending_idx
  ON healthcare.notification_outbox (created_at, idempotency_key)
  WHERE delivery_state = 'queued';

CREATE INDEX IF NOT EXISTS notification_outbox_lease_idx
  ON healthcare.notification_outbox (lease_expires_at)
  WHERE delivery_state = 'queued' AND lease_expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS healthcare.notification_receipts (
  idempotency_key text NOT NULL REFERENCES healthcare.notification_outbox(idempotency_key),
  receipt_id text NOT NULL CHECK (length(btrim(receipt_id)) > 0),
  delivery_state text NOT NULL CHECK (delivery_state IN ('sent', 'delivered', 'failed')),
  attempt smallint NOT NULL CHECK (attempt BETWEEN 1 AND 3),
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (idempotency_key, receipt_id)
);

CREATE INDEX IF NOT EXISTS notification_receipts_history_idx
  ON healthcare.notification_receipts (idempotency_key, occurred_at, receipt_id);

COMMIT;
