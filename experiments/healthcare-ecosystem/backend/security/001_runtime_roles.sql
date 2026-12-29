DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rakshak_membership_reader') THEN
    CREATE ROLE rakshak_membership_reader NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rakshak_patient_blood') THEN
    CREATE ROLE rakshak_patient_blood NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rakshak_coordinator_blood') THEN
    CREATE ROLE rakshak_coordinator_blood NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rakshak_hospital_blood_reader') THEN
    CREATE ROLE rakshak_hospital_blood_reader NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rakshak_public_content_reader') THEN
    CREATE ROLE rakshak_public_content_reader NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rakshak_outbox_publisher') THEN
    CREATE ROLE rakshak_outbox_publisher NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
END
$roles$;

ALTER ROLE rakshak_membership_reader NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_patient_blood NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_coordinator_blood NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_hospital_blood_reader NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_public_content_reader NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_outbox_publisher NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

REVOKE ALL ON SCHEMA platform, directory, blood, outbox, integration, content FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA platform, directory, blood, outbox, integration, content FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA platform, directory, blood, outbox, integration, content FROM PUBLIC;

GRANT USAGE ON SCHEMA platform, directory TO rakshak_membership_reader;
GRANT SELECT (id, person_id, organisation_id, role, status, starts_at, ends_at)
  ON platform.membership TO rakshak_membership_reader;
GRANT SELECT (id, status)
  ON platform.organisation TO rakshak_membership_reader;
GRANT SELECT (id, organisation_id, status)
  ON directory.facility TO rakshak_membership_reader;

GRANT rakshak_membership_reader TO
  rakshak_patient_blood,
  rakshak_coordinator_blood,
  rakshak_hospital_blood_reader;

GRANT USAGE ON SCHEMA platform, directory, blood, outbox
  TO rakshak_patient_blood, rakshak_coordinator_blood, rakshak_hospital_blood_reader;

GRANT SELECT (id, name, type, status)
  ON platform.organisation
  TO rakshak_patient_blood, rakshak_coordinator_blood, rakshak_hospital_blood_reader;

GRANT SELECT (id, name, organisation_id, status)
  ON directory.facility
  TO rakshak_patient_blood, rakshak_coordinator_blood, rakshak_hospital_blood_reader;

GRANT SELECT (
  id, patient_person_id, hospital_facility_id, receiving_organisation_id,
  status, version, submission_key, created_at, updated_at
) ON blood.request TO rakshak_patient_blood;

GRANT INSERT (
  id, patient_person_id, hospital_facility_id, receiving_organisation_id,
  status, version, submission_key
) ON blood.request TO rakshak_patient_blood;

GRANT SELECT (request_id, sequence, previous_status, next_status, occurred_at)
  ON blood.transition TO rakshak_patient_blood;

GRANT INSERT (id, request_id, sequence, actor_person_id, next_status)
  ON blood.transition TO rakshak_patient_blood;

GRANT INSERT (id, aggregate_id, aggregate_version, event_type, schema_version, payload)
  ON outbox.event TO rakshak_patient_blood;

GRANT SELECT (
  id, hospital_facility_id, receiving_organisation_id,
  status, version, created_at, updated_at
) ON blood.request TO rakshak_coordinator_blood;

GRANT UPDATE (status, version, updated_at)
  ON blood.request TO rakshak_coordinator_blood;

GRANT SELECT (request_id, sequence, previous_status, next_status, occurred_at)
  ON blood.transition TO rakshak_coordinator_blood;

GRANT INSERT (
  id, request_id, sequence, actor_person_id, actor_membership_id,
  previous_status, next_status, reason
) ON blood.transition TO rakshak_coordinator_blood;

GRANT INSERT (id, aggregate_id, aggregate_version, event_type, schema_version, payload)
  ON outbox.event TO rakshak_coordinator_blood;

GRANT SELECT (
  id, hospital_facility_id, receiving_organisation_id,
  status, version, created_at, updated_at
) ON blood.request TO rakshak_hospital_blood_reader;

GRANT SELECT (request_id, sequence, previous_status, next_status, occurred_at)
  ON blood.transition TO rakshak_hospital_blood_reader;

GRANT USAGE ON SCHEMA content TO rakshak_public_content_reader;
GRANT SELECT (id, kind, title, body, published_at, ends_at)
  ON content.public_post TO rakshak_public_content_reader;
ALTER TABLE content.public_post ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rakshak_public_posts_only ON content.public_post;
CREATE POLICY rakshak_public_posts_only ON content.public_post
  FOR SELECT TO rakshak_public_content_reader
  USING (
    state = 'published'
    AND published_at <= now()
    AND (ends_at IS NULL OR ends_at > now())
  );

GRANT USAGE ON SCHEMA outbox TO rakshak_outbox_publisher;
GRANT SELECT (
  id, aggregate_id, aggregate_version, event_type, schema_version,
  payload, created_at, published_at
) ON outbox.event TO rakshak_outbox_publisher;
GRANT UPDATE (published_at)
  ON outbox.event TO rakshak_outbox_publisher;
