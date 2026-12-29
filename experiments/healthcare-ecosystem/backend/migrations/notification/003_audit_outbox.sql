CREATE SCHEMA audit_outbox;

CREATE TABLE audit_outbox.event (
  id uuid PRIMARY KEY,
  event_type text NOT NULL CHECK (event_type IN (
    'notification.plan.created',
    'notification.delivery.outcome',
    'notification.inbox.viewed',
    'notification.inbox.item_read'
  )),
  source_event_id uuid REFERENCES notification.attempt(id),
  actor_type text NOT NULL CHECK (actor_type IN ('person', 'service')),
  actor_person_id uuid,
  resource_type text NOT NULL CHECK (
    resource_type IN ('notification_attempt', 'notification_inbox')
  ),
  resource_id uuid REFERENCES notification.attempt(id),
  operation text NOT NULL CHECK (operation IN ('plan', 'delivery_outcome', 'read')),
  outcome text NOT NULL CHECK (outcome IN ('success', 'failure')),
  reason_code text CHECK (
    reason_code IS NULL OR reason_code ~ '^[a-z0-9_.-]{1,64}$'
  ),
  correlation_id uuid,
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  published_at timestamptz,
  CHECK (
    (actor_type = 'person' AND actor_person_id IS NOT NULL)
    OR
    (actor_type = 'service' AND actor_person_id IS NULL)
  ),
  UNIQUE (source_event_id, event_type)
);

CREATE INDEX notification_audit_outbox_pending
  ON audit_outbox.event (recorded_at, id)
  WHERE published_at IS NULL;

GRANT USAGE ON SCHEMA audit_outbox
  TO rakshak_notification_worker, rakshak_notification_recipient;
GRANT INSERT (
  id, event_type, source_event_id, actor_type, actor_person_id,
  resource_type, resource_id, operation, outcome, reason_code,
  correlation_id, occurred_at
) ON audit_outbox.event TO
  rakshak_notification_worker, rakshak_notification_recipient;

ALTER TABLE audit_outbox.event ENABLE ROW LEVEL SECURITY;
CREATE POLICY notification_worker_audit_insert
  ON audit_outbox.event FOR INSERT TO rakshak_notification_worker
  WITH CHECK (
    actor_type = 'service'
    AND actor_person_id IS NULL
    AND event_type IN (
      'notification.plan.created',
      'notification.delivery.outcome'
    )
    AND resource_type = 'notification_attempt'
    AND resource_id IS NOT NULL
    AND source_event_id = resource_id
    AND operation IN ('plan', 'delivery_outcome')
    AND EXISTS (
      SELECT 1
      FROM notification.attempt AS attempt
      WHERE attempt.id = resource_id
    )
  );

CREATE POLICY notification_recipient_audit_insert
  ON audit_outbox.event FOR INSERT TO rakshak_notification_recipient
  WITH CHECK (
    actor_type = 'person'
    AND actor_person_id =
      NULLIF(current_setting('rakshak.person_id', true), '')::uuid
    AND outcome = 'success'
    AND (
      (
        event_type = 'notification.inbox.viewed'
        AND resource_type = 'notification_inbox'
        AND resource_id IS NULL
        AND source_event_id IS NULL
        AND operation = 'read'
      )
      OR
      (
        event_type = 'notification.inbox.item_read'
        AND resource_type = 'notification_attempt'
        AND resource_id IS NOT NULL
        AND source_event_id = resource_id
        AND operation = 'read'
        AND EXISTS (
          SELECT 1
          FROM notification.read_receipt AS receipt
          WHERE receipt.attempt_id = resource_id
            AND receipt.recipient_person_id = actor_person_id
        )
      )
    )
  );
