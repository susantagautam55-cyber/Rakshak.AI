DO $roles$
BEGIN
  CREATE ROLE rakshak_blood_patient NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_blood_coordinator NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_blood_hospital_reader NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_blood_outbox_publisher NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_blood_outbox_owner NOLOGIN BYPASSRLS;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

GRANT USAGE ON SCHEMA blood TO
  rakshak_blood_patient, rakshak_blood_coordinator, rakshak_blood_hospital_reader;
GRANT USAGE ON SCHEMA outbox TO
  rakshak_blood_patient, rakshak_blood_coordinator, rakshak_blood_outbox_publisher;

GRANT SELECT (
  id, patient_person_id, hospital_facility_id, receiving_organisation_id,
  status, version, submission_key, created_at, updated_at
) ON blood.request TO rakshak_blood_patient;
GRANT INSERT (
  id, patient_person_id, hospital_facility_id, receiving_organisation_id,
  status, version, submission_key
) ON blood.request TO rakshak_blood_patient;

GRANT SELECT (
  id, hospital_facility_id, receiving_organisation_id, status, version,
  created_at, updated_at
) ON blood.request TO rakshak_blood_coordinator;
GRANT UPDATE (status, version, updated_at)
  ON blood.request TO rakshak_blood_coordinator;

GRANT SELECT (
  id, hospital_facility_id, receiving_organisation_id, status, version,
  created_at, updated_at
) ON blood.request TO rakshak_blood_hospital_reader;

GRANT SELECT (request_id, sequence, previous_status, next_status, occurred_at)
  ON blood.transition TO
    rakshak_blood_patient, rakshak_blood_coordinator, rakshak_blood_hospital_reader;
GRANT SELECT (request_id, sequence)
  ON blood.transition TO rakshak_blood_coordinator;
GRANT INSERT (
  id, request_id, sequence, actor_person_id, actor_membership_id,
  previous_status, next_status, reason
) ON blood.transition TO rakshak_blood_patient, rakshak_blood_coordinator;

GRANT INSERT (
  id, aggregate_id, aggregate_version, event_type, schema_version, payload
) ON outbox.event TO rakshak_blood_patient, rakshak_blood_coordinator;

ALTER TABLE blood.request ENABLE ROW LEVEL SECURITY;
CREATE POLICY blood_patient_read
  ON blood.request FOR SELECT TO rakshak_blood_patient
  USING (patient_person_id = NULLIF(current_setting('rakshak.person_id', true), '')::uuid);
CREATE POLICY blood_patient_submit
  ON blood.request FOR INSERT TO rakshak_blood_patient
  WITH CHECK (
    patient_person_id = NULLIF(current_setting('rakshak.person_id', true), '')::uuid
    AND status = 'submitted' AND version = 1
  );
CREATE POLICY blood_coordinator_read
  ON blood.request FOR SELECT TO rakshak_blood_coordinator
  USING (receiving_organisation_id = NULLIF(current_setting('rakshak.organisation_id', true), '')::uuid);
CREATE POLICY blood_coordinator_update
  ON blood.request FOR UPDATE TO rakshak_blood_coordinator
  USING (receiving_organisation_id = NULLIF(current_setting('rakshak.organisation_id', true), '')::uuid)
  WITH CHECK (receiving_organisation_id = NULLIF(current_setting('rakshak.organisation_id', true), '')::uuid);
CREATE POLICY blood_hospital_read
  ON blood.request FOR SELECT TO rakshak_blood_hospital_reader
  USING (hospital_facility_id = NULLIF(current_setting('rakshak.facility_id', true), '')::uuid);

ALTER TABLE blood.transition ENABLE ROW LEVEL SECURITY;
CREATE POLICY blood_patient_transition_read
  ON blood.transition FOR SELECT TO rakshak_blood_patient
  USING (EXISTS (SELECT 1 FROM blood.request WHERE blood.request.id = request_id));
CREATE POLICY blood_patient_transition_insert
  ON blood.transition FOR INSERT TO rakshak_blood_patient
  WITH CHECK (
    actor_person_id = NULLIF(current_setting('rakshak.person_id', true), '')::uuid
    AND actor_membership_id IS NULL AND sequence = 1
    AND previous_status IS NULL AND next_status = 'submitted'
    AND EXISTS (
      SELECT 1 FROM blood.request
      WHERE blood.request.id = request_id
        AND blood.request.status = 'submitted'
        AND blood.request.version = 1
    )
  );
CREATE POLICY blood_coordinator_transition_read
  ON blood.transition FOR SELECT TO rakshak_blood_coordinator
  USING (EXISTS (SELECT 1 FROM blood.request WHERE blood.request.id = request_id));
CREATE POLICY blood_coordinator_transition_insert
  ON blood.transition FOR INSERT TO rakshak_blood_coordinator
  WITH CHECK (
    actor_person_id = NULLIF(current_setting('rakshak.person_id', true), '')::uuid
    AND actor_membership_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM blood.request
      WHERE blood.request.id = request_id
        AND blood.request.receiving_organisation_id =
          NULLIF(current_setting('rakshak.organisation_id', true), '')::uuid
    )
  );
CREATE POLICY blood_hospital_transition_read
  ON blood.transition FOR SELECT TO rakshak_blood_hospital_reader
  USING (EXISTS (SELECT 1 FROM blood.request WHERE blood.request.id = request_id));

ALTER TABLE outbox.event ENABLE ROW LEVEL SECURITY;
CREATE POLICY blood_patient_outbox_insert
  ON outbox.event FOR INSERT TO rakshak_blood_patient
  WITH CHECK (
    event_type = 'healthcare.blood.request.submitted'
    AND schema_version = 1 AND aggregate_version = 1
    AND payload ->> 'requestId' = aggregate_id::text
    AND payload ->> 'status' = 'submitted'
    AND EXISTS (
      SELECT 1 FROM blood.request
      WHERE blood.request.id = aggregate_id
        AND blood.request.patient_person_id =
          NULLIF(current_setting('rakshak.person_id', true), '')::uuid
        AND blood.request.status = 'submitted'
        AND blood.request.version = 1
    )
  );
CREATE POLICY blood_coordinator_outbox_insert
  ON outbox.event FOR INSERT TO rakshak_blood_coordinator
  WITH CHECK (
    schema_version = 1
    AND payload ->> 'requestId' = aggregate_id::text
    AND EXISTS (
      SELECT 1 FROM blood.request
      WHERE blood.request.id = aggregate_id
        AND blood.request.receiving_organisation_id =
          NULLIF(current_setting('rakshak.organisation_id', true), '')::uuid
        AND event_type = 'healthcare.blood.request.' || blood.request.status
        AND aggregate_version = blood.request.version
        AND payload ->> 'status' = blood.request.status
        AND EXISTS (
          SELECT 1 FROM blood.transition AS transition
          WHERE transition.request_id = aggregate_id
            AND transition.sequence = blood.request.version
        )
    )
  );

CREATE POLICY blood_outbox_pending_read
  ON outbox.event FOR SELECT TO rakshak_blood_outbox_publisher
  USING (published_at IS NULL);

GRANT USAGE, CREATE ON SCHEMA outbox TO rakshak_blood_outbox_owner;
GRANT SELECT (
  id, aggregate_id, aggregate_version, event_type, schema_version,
  payload, created_at, published_at
), UPDATE (published_at)
  ON outbox.event TO rakshak_blood_outbox_owner;
GRANT rakshak_blood_outbox_owner TO CURRENT_USER;

SET ROLE rakshak_blood_outbox_owner;
CREATE OR REPLACE FUNCTION outbox.claim_pending(p_limit integer)
RETURNS TABLE (
  id uuid, aggregate_id uuid, aggregate_version integer, event_type text,
  schema_version integer, payload jsonb, created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 500 THEN
    RAISE EXCEPTION 'INVALID_LIMIT';
  END IF;
  RETURN QUERY
    SELECT event.id, event.aggregate_id, event.aggregate_version,
           event.event_type, event.schema_version, event.payload, event.created_at
    FROM outbox.event AS event
    WHERE event.published_at IS NULL
    ORDER BY event.created_at, event.id
    LIMIT p_limit
    FOR UPDATE SKIP LOCKED;
END
$function$;

CREATE OR REPLACE FUNCTION outbox.mark_published(p_event_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  UPDATE outbox.event
  SET published_at = clock_timestamp()
  WHERE id = p_event_id AND published_at IS NULL;
  RETURN FOUND;
END
$function$;
RESET ROLE;

REVOKE CREATE ON SCHEMA outbox FROM rakshak_blood_outbox_owner;
REVOKE rakshak_blood_outbox_owner FROM CURRENT_USER;
REVOKE ALL ON FUNCTION outbox.claim_pending(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION outbox.mark_published(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION outbox.claim_pending(integer), outbox.mark_published(uuid)
  TO rakshak_blood_outbox_publisher;

DO $roles$
BEGIN
  CREATE ROLE rakshak_blood_patient_runtime NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_blood_coordinator_runtime NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_blood_hospital_runtime NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

GRANT rakshak_blood_patient TO rakshak_blood_patient_runtime;
GRANT rakshak_blood_coordinator TO rakshak_blood_coordinator_runtime;
GRANT rakshak_blood_hospital_reader TO rakshak_blood_hospital_runtime;


DO $roles$
BEGIN
  CREATE ROLE rakshak_blood_outbox_publisher_runtime NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;
GRANT rakshak_blood_outbox_publisher TO rakshak_blood_outbox_publisher_runtime;

DO $database_access$
DECLARE
  database_name text := current_database();
  migration_operator text := session_user;
BEGIN
  EXECUTE format('REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', database_name);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', database_name, migration_operator);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO rakshak_blood_patient_runtime', database_name);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO rakshak_blood_coordinator_runtime', database_name);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO rakshak_blood_hospital_runtime', database_name);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO rakshak_blood_outbox_publisher_runtime', database_name);
END
$database_access$;
