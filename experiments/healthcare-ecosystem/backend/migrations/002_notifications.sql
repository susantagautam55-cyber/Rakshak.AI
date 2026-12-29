CREATE SCHEMA integration;

CREATE TABLE integration.notification_attempt (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES blood.request(id),
  recipient_person_id uuid NOT NULL REFERENCES platform.person(id),
  event_id uuid NOT NULL REFERENCES outbox.event(id),
  channel text NOT NULL,
  purpose text NOT NULL,
  status text NOT NULL CHECK (status IN ('planned', 'sent', 'failed')),
  attempted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, recipient_person_id, channel, purpose)
);

CREATE INDEX notification_request_history
  ON integration.notification_attempt(request_id, attempted_at);
