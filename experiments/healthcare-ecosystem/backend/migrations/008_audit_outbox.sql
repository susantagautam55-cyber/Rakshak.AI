CREATE SCHEMA audit_outbox;
REVOKE ALL ON SCHEMA audit_outbox FROM PUBLIC;

CREATE TABLE audit_outbox.event (
  id uuid PRIMARY KEY,
  event_type text NOT NULL CHECK (event_type IN (
    'identity.session.created',
    'identity.session.rotated',
    'identity.session.revoked',
    'blood.request.submitted',
    'blood.request.transitioned'
  )),
  source_event_id uuid NOT NULL,
  actor_type text NOT NULL CHECK (actor_type = 'person'),
  actor_person_id uuid NOT NULL,
  resource_type text NOT NULL CHECK (resource_type IN ('app_session', 'blood_request')),
  resource_id uuid NOT NULL,
  operation text NOT NULL CHECK (
    operation IN ('create', 'rotate', 'revoke', 'submit', 'transition')
  ),
  outcome text NOT NULL CHECK (outcome = 'success'),
  reason_code text CHECK (
    reason_code IS NULL OR reason_code ~ '^[a-z0-9_.-]{1,64}$'
  ),
  correlation_id uuid,
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  published_at timestamptz,
  UNIQUE (source_event_id, event_type),
  CHECK (
    (event_type = 'identity.session.created' AND resource_type = 'app_session' AND operation = 'create')
    OR
    (event_type = 'identity.session.rotated' AND resource_type = 'app_session' AND operation = 'rotate')
    OR
    (event_type = 'identity.session.revoked' AND resource_type = 'app_session' AND operation = 'revoke')
    OR
    (event_type = 'blood.request.submitted' AND resource_type = 'blood_request' AND operation = 'submit')
    OR
    (event_type = 'blood.request.transitioned' AND resource_type = 'blood_request' AND operation = 'transition')
  )
);

CREATE INDEX audit_outbox_pending
  ON audit_outbox.event (recorded_at, id)
  WHERE published_at IS NULL;

REVOKE ALL ON audit_outbox.event FROM PUBLIC;
ALTER TABLE audit_outbox.event ENABLE ROW LEVEL SECURITY;
