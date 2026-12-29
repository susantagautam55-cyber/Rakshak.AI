CREATE TABLE integration.notification_read (
  attempt_id uuid PRIMARY KEY REFERENCES integration.notification_attempt(id),
  read_at timestamptz NOT NULL DEFAULT now()
);
