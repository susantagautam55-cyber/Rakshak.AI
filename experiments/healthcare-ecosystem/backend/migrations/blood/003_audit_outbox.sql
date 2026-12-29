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
DO $roles$
BEGIN
  CREATE ROLE rakshak_blood_audit_check_owner
    NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

GRANT USAGE ON SCHEMA outbox, blood, audit_outbox
  TO rakshak_blood_audit_check_owner;
GRANT SELECT (id, aggregate_id, aggregate_version, event_type, schema_version, payload)
  ON outbox.event TO rakshak_blood_audit_check_owner;
GRANT SELECT (request_id, sequence, actor_person_id, previous_status, next_status)
  ON blood.transition TO rakshak_blood_audit_check_owner;
GRANT CREATE ON SCHEMA audit_outbox TO rakshak_blood_audit_check_owner;

CREATE POLICY blood_audit_source_event_read
  ON outbox.event FOR SELECT TO rakshak_blood_audit_check_owner
  USING (true);
CREATE POLICY blood_audit_source_transition_read
  ON blood.transition FOR SELECT TO rakshak_blood_audit_check_owner
  USING (true);

GRANT rakshak_blood_audit_check_owner TO CURRENT_USER;
SET ROLE rakshak_blood_audit_check_owner;
CREATE OR REPLACE FUNCTION audit_outbox.is_valid_blood_source_event(
  p_source_event_id uuid,
  p_resource_id uuid,
  p_actor_person_id uuid,
  p_event_type text,
  p_operation text,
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
    FROM outbox.event AS source_event
    JOIN blood.transition AS source_transition
      ON source_transition.request_id = source_event.aggregate_id
      AND source_transition.sequence = source_event.aggregate_version
    WHERE source_event.id = p_source_event_id
      AND source_event.aggregate_id = p_resource_id
      AND source_event.schema_version = 1
      AND source_event.payload ->> 'requestId' = p_resource_id::text
      AND source_event.payload ->> 'status' = p_reason_code
      AND source_transition.actor_person_id = p_actor_person_id
      AND source_transition.next_status = p_reason_code
      AND (
        (
          p_event_type = 'blood.request.submitted'
          AND p_operation = 'submit'
          AND p_reason_code = 'submitted'
          AND source_event.event_type = 'healthcare.blood.request.submitted'
          AND source_event.aggregate_version = 1
          AND source_transition.sequence = 1
          AND source_transition.previous_status IS NULL
        )
        OR
        (
          p_event_type = 'blood.request.transitioned'
          AND p_operation = 'transition'
          AND p_reason_code <> 'submitted'
          AND source_event.event_type = 'healthcare.blood.request.' || p_reason_code
          AND source_event.aggregate_version > 1
        )
      )
  )
$function$;
REVOKE ALL ON FUNCTION audit_outbox.is_valid_blood_source_event(
  uuid, uuid, uuid, text, text, text
) FROM PUBLIC;
RESET ROLE;
REVOKE CREATE ON SCHEMA audit_outbox FROM rakshak_blood_audit_check_owner;
REVOKE rakshak_blood_audit_check_owner FROM CURRENT_USER;
GRANT EXECUTE ON FUNCTION audit_outbox.is_valid_blood_source_event(
  uuid, uuid, uuid, text, text, text
) TO rakshak_blood_patient, rakshak_blood_coordinator;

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
    AND audit_outbox.is_valid_blood_source_event(
      source_event_id, resource_id, actor_person_id,
      event_type, operation, reason_code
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
    AND audit_outbox.is_valid_blood_source_event(
      source_event_id, resource_id, actor_person_id,
      event_type, operation, reason_code
    )
  );
