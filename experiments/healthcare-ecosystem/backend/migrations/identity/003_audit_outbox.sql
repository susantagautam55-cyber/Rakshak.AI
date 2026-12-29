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
CREATE POLICY identity_session_audit_insert
  ON audit_outbox.event FOR INSERT TO rakshak_identity_session_manager
  WITH CHECK (
    actor_person_id IS NOT NULL
    AND resource_type = 'app_session'
    AND outcome = 'success'
    AND (
      (event_type = 'identity.session.created' AND operation = 'create')
      OR (event_type = 'identity.session.rotated' AND operation = 'rotate')
      OR (event_type = 'identity.session.revoked' AND operation = 'revoke')
    )
    AND EXISTS (
      SELECT 1
      FROM platform.app_session AS session
      WHERE session.id = resource_id
        AND session.person_id = actor_person_id
    )
  );
