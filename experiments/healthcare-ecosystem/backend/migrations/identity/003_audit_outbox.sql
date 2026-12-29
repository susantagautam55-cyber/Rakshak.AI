CREATE SCHEMA audit_outbox;

CREATE TABLE audit_outbox.event (
  id uuid PRIMARY KEY,
  event_type text NOT NULL CHECK (event_type IN (
    'identity.session.created',
    'identity.session.rotated',
    'identity.session.revoked'
  )),
  source_event_id uuid NOT NULL REFERENCES platform.session_event(id),
  actor_type text NOT NULL CHECK (actor_type = 'person'),
  actor_person_id uuid NOT NULL,
  resource_type text NOT NULL CHECK (resource_type = 'app_session'),
  resource_id uuid NOT NULL REFERENCES platform.app_session(id),
  operation text NOT NULL CHECK (operation IN ('create', 'rotate', 'revoke')),
  outcome text NOT NULL CHECK (outcome = 'success'),
  reason_code text CHECK (
    reason_code IS NULL OR reason_code ~ '^[a-z0-9_.-]{1,64}$'
  ),
  correlation_id uuid,
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  published_at timestamptz,
  UNIQUE (source_event_id, event_type)
);

CREATE INDEX identity_audit_outbox_pending
  ON audit_outbox.event (recorded_at, id)
  WHERE published_at IS NULL;

GRANT USAGE ON SCHEMA audit_outbox TO rakshak_identity_session_manager;
GRANT INSERT (
  id, event_type, source_event_id, actor_type, actor_person_id,
  resource_type, resource_id, operation, outcome, reason_code,
  correlation_id, occurred_at
) ON audit_outbox.event TO rakshak_identity_session_manager;

ALTER TABLE audit_outbox.event ENABLE ROW LEVEL SECURITY;
DO $roles$
BEGIN
  CREATE ROLE rakshak_identity_audit_check_owner
    NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

GRANT USAGE ON SCHEMA platform, audit_outbox
  TO rakshak_identity_audit_check_owner;
GRANT SELECT (id, session_id, person_id, event_type, reason, occurred_at)
  ON platform.session_event TO rakshak_identity_audit_check_owner;
GRANT CREATE ON SCHEMA audit_outbox TO rakshak_identity_audit_check_owner;
GRANT rakshak_identity_audit_check_owner TO CURRENT_USER;

SET ROLE rakshak_identity_audit_check_owner;
CREATE OR REPLACE FUNCTION audit_outbox.is_valid_session_event(
  p_source_event_id uuid,
  p_resource_id uuid,
  p_actor_person_id uuid,
  p_event_type text,
  p_operation text,
  p_reason_code text,
  p_occurred_at timestamptz
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM platform.session_event AS source_event
    WHERE source_event.id = p_source_event_id
      AND source_event.session_id = p_resource_id
      AND source_event.person_id = p_actor_person_id
      AND source_event.occurred_at = p_occurred_at
      AND (
        (
          p_event_type = 'identity.session.created'
          AND p_operation = 'create'
          AND p_reason_code = 'sign_in'
          AND source_event.event_type = 'created'
          AND source_event.reason = 'sign_in'
        )
        OR
        (
          p_event_type = 'identity.session.rotated'
          AND p_operation = 'rotate'
          AND p_reason_code = 'rotation'
          AND source_event.event_type = 'rotated'
          AND source_event.reason = 'rotation'
        )
        OR
        (
          p_event_type = 'identity.session.revoked'
          AND p_operation = 'revoke'
          AND p_reason_code IN ('logout', 'account_recovery', 'security_action')
          AND source_event.event_type = 'revoked'
          AND source_event.reason = p_reason_code
        )
      )
  )
$function$;
REVOKE ALL ON FUNCTION audit_outbox.is_valid_session_event(
  uuid, uuid, uuid, text, text, text, timestamptz
) FROM PUBLIC;
RESET ROLE;
REVOKE CREATE ON SCHEMA audit_outbox FROM rakshak_identity_audit_check_owner;
REVOKE rakshak_identity_audit_check_owner FROM CURRENT_USER;
GRANT EXECUTE ON FUNCTION audit_outbox.is_valid_session_event(
  uuid, uuid, uuid, text, text, text, timestamptz
) TO rakshak_identity_session_manager;

CREATE POLICY identity_session_audit_insert
  ON audit_outbox.event FOR INSERT TO rakshak_identity_session_manager
  WITH CHECK (
    actor_type = 'person'
    AND actor_person_id IS NOT NULL
    AND resource_type = 'app_session'
    AND operation IN ('create', 'rotate', 'revoke')
    AND outcome = 'success'
    AND EXISTS (
      SELECT 1
      FROM platform.app_session AS session
      WHERE session.id = resource_id
        AND session.person_id = actor_person_id
    )
    AND audit_outbox.is_valid_session_event(
      source_event_id, resource_id, actor_person_id,
      event_type, operation, reason_code, occurred_at
    )
  );
