CREATE SCHEMA audit_outbox;

CREATE TABLE audit_outbox.event (
  id uuid PRIMARY KEY,
  event_type text NOT NULL CHECK (event_type IN (
    'blood.request.submitted',
    'blood.request.transitioned'
  )),
  source_event_id uuid NOT NULL REFERENCES outbox.event(id),
  actor_type text NOT NULL CHECK (actor_type = 'person'),
  actor_person_id uuid NOT NULL,
  resource_type text NOT NULL CHECK (resource_type = 'blood_request'),
  resource_id uuid NOT NULL REFERENCES blood.request(id),
  operation text NOT NULL CHECK (operation IN ('submit', 'transition')),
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

CREATE INDEX blood_audit_outbox_pending
  ON audit_outbox.event (recorded_at, id)
  WHERE published_at IS NULL;

GRANT USAGE ON SCHEMA audit_outbox
  TO rakshak_blood_patient, rakshak_blood_coordinator;
GRANT INSERT (
  id, event_type, source_event_id, actor_type, actor_person_id,
  resource_type, resource_id, operation, outcome, reason_code,
  correlation_id, occurred_at
) ON audit_outbox.event TO
  rakshak_blood_patient, rakshak_blood_coordinator;

ALTER TABLE audit_outbox.event ENABLE ROW LEVEL SECURITY;
CREATE POLICY blood_patient_audit_insert
  ON audit_outbox.event FOR INSERT TO rakshak_blood_patient
  WITH CHECK (
    event_type = 'blood.request.submitted'
    AND actor_type = 'person'
    AND actor_person_id =
      NULLIF(current_setting('rakshak.person_id', true), '')::uuid
    AND resource_type = 'blood_request'
    AND operation = 'submit'
    AND outcome = 'success'
    AND EXISTS (
      SELECT 1
      FROM blood.request AS request
      WHERE request.id = resource_id
        AND request.patient_person_id = actor_person_id
        AND request.status = 'submitted'
        AND request.version = 1
    )
  );

CREATE POLICY blood_coordinator_audit_insert
  ON audit_outbox.event FOR INSERT TO rakshak_blood_coordinator
  WITH CHECK (
    event_type = 'blood.request.transitioned'
    AND actor_type = 'person'
    AND actor_person_id =
      NULLIF(current_setting('rakshak.person_id', true), '')::uuid
    AND resource_type = 'blood_request'
    AND operation = 'transition'
    AND outcome = 'success'
    AND EXISTS (
      SELECT 1
      FROM blood.request AS request
      WHERE request.id = resource_id
        AND request.receiving_organisation_id =
          NULLIF(current_setting('rakshak.organisation_id', true), '')::uuid
    )
  );
