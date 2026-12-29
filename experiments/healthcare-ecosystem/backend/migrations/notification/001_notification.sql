CREATE SCHEMA notification;

CREATE TABLE notification.attempt (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL,
  recipient_person_id uuid NOT NULL,
  event_id uuid NOT NULL,
  channel text NOT NULL CHECK (channel IN ('in_app')),
  purpose text NOT NULL CHECK (purpose IN ('review_request', 'request_update')),
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'sent', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  attempted_at timestamptz,
  UNIQUE (event_id, recipient_person_id, channel, purpose),
  UNIQUE (id, recipient_person_id),
  CHECK (
    (status = 'planned' AND attempted_at IS NULL)
    OR
    (status IN ('sent', 'failed') AND attempted_at IS NOT NULL)
  )
);

CREATE TABLE notification.read_receipt (
  attempt_id uuid PRIMARY KEY,
  recipient_person_id uuid NOT NULL,
  read_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (attempt_id, recipient_person_id)
    REFERENCES notification.attempt (id, recipient_person_id)
);

CREATE INDEX notification_attempt_recipient_recent
  ON notification.attempt (recipient_person_id, attempted_at DESC, id DESC)
  WHERE status = 'sent' AND channel = 'in_app';
