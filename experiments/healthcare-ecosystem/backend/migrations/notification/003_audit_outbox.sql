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


DO $roles$
BEGIN
  CREATE ROLE rakshak_notification_audit_check_owner
    NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

ALTER ROLE rakshak_notification_audit_check_owner
  NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

GRANT USAGE ON SCHEMA notification, audit_outbox
  TO rakshak_notification_audit_check_owner;
GRANT SELECT (id, status, attempted_at, channel, purpose)
  ON notification.attempt TO rakshak_notification_audit_check_owner;
GRANT CREATE ON SCHEMA audit_outbox
  TO rakshak_notification_audit_check_owner;

CREATE POLICY notification_audit_check_attempt_read
  ON notification.attempt FOR SELECT TO rakshak_notification_audit_check_owner
  USING (true);

GRANT rakshak_notification_audit_check_owner TO CURRENT_USER;
SET ROLE rakshak_notification_audit_check_owner;

CREATE OR REPLACE FUNCTION audit_outbox.is_valid_notification_worker_event(
  p_source_event_id uuid,
  p_resource_id uuid,
  p_event_type text,
  p_operation text,
  p_outcome text,
  p_reason_code text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM notification.attempt AS attempt
    WHERE attempt.id = p_resource_id
      AND p_source_event_id = attempt.id
      AND attempt.channel = 'in_app'
      AND (
        (
          p_event_type = 'notification.plan.created'
          AND p_operation = 'plan'
          AND p_outcome = 'success'
          AND p_reason_code = 'planned'
          AND attempt.status = 'planned'
          AND attempt.attempted_at IS NULL
        )
        OR
        (
          p_event_type = 'notification.delivery.outcome'
          AND p_operation = 'delivery_outcome'
          AND attempt.status IN ('sent', 'failed')
          AND attempt.attempted_at IS NOT NULL
          AND p_reason_code = attempt.status
          AND p_outcome = CASE
            WHEN attempt.status = 'sent' THEN 'success'
            ELSE 'failure'
          END
        )
      )
  )
$function$;

REVOKE ALL ON FUNCTION audit_outbox.is_valid_notification_worker_event(
  uuid, uuid, text, text, text, text
) FROM PUBLIC;
RESET ROLE;
REVOKE CREATE ON SCHEMA audit_outbox
  FROM rakshak_notification_audit_check_owner;
REVOKE rakshak_notification_audit_check_owner FROM CURRENT_USER;
GRANT EXECUTE ON FUNCTION audit_outbox.is_valid_notification_worker_event(
  uuid, uuid, text, text, text, text
) TO rakshak_notification_worker;

DROP POLICY notification_worker_audit_insert ON audit_outbox.event;
CREATE POLICY notification_worker_audit_insert
  ON audit_outbox.event FOR INSERT TO rakshak_notification_worker
  WITH CHECK (
    actor_type = 'service'
    AND actor_person_id IS NULL
    AND resource_type = 'notification_attempt'
    AND resource_id IS NOT NULL
    AND operation IN ('plan', 'delivery_outcome')
    AND audit_outbox.is_valid_notification_worker_event(
      source_event_id, resource_id, event_type,
      operation, outcome, reason_code
    )
  );
