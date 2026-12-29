DO $roles$
BEGIN
  CREATE ROLE rakshak_organisation_directory_reader NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_organisation_membership_reader NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_organisation_authoriser NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

GRANT USAGE ON SCHEMA platform, directory
  TO rakshak_organisation_directory_reader, rakshak_organisation_membership_reader;

GRANT SELECT (id, name, type, status)
  ON platform.organisation
  TO rakshak_organisation_directory_reader, rakshak_organisation_membership_reader;

GRANT SELECT (id, organisation_id, name, status)
  ON directory.facility
  TO rakshak_organisation_directory_reader, rakshak_organisation_membership_reader;

GRANT SELECT (id, person_id, organisation_id, role, status, starts_at, ends_at)
  ON platform.membership TO rakshak_organisation_membership_reader;

GRANT rakshak_organisation_membership_reader,
      rakshak_organisation_directory_reader
  TO rakshak_organisation_authoriser;

ALTER TABLE platform.organisation ENABLE ROW LEVEL SECURITY;
CREATE POLICY organisation_active_directory
  ON platform.organisation
  FOR SELECT TO rakshak_organisation_directory_reader,
                   rakshak_organisation_membership_reader,
                   rakshak_organisation_authoriser
  USING (status = 'active');

ALTER TABLE directory.facility ENABLE ROW LEVEL SECURITY;
CREATE POLICY facility_active_directory
  ON directory.facility
  FOR SELECT TO rakshak_organisation_directory_reader,
                   rakshak_organisation_membership_reader,
                   rakshak_organisation_authoriser
  USING (status = 'active');

ALTER TABLE platform.membership ENABLE ROW LEVEL SECURITY;
CREATE POLICY membership_own_person
  ON platform.membership
  FOR SELECT TO rakshak_organisation_membership_reader,
                   rakshak_organisation_authoriser
  USING (
    person_id = NULLIF(current_setting('rakshak.person_id', true), '')::uuid
  );

DO $roles$
BEGIN
  CREATE ROLE rakshak_organisation_runtime NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;
GRANT rakshak_organisation_membership_reader,
      rakshak_organisation_directory_reader
  TO rakshak_organisation_runtime;


DO $database_access$
DECLARE
  database_name text := current_database();
  migration_operator text := session_user;
BEGIN
  EXECUTE format('REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', database_name);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', database_name, migration_operator);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO rakshak_organisation_runtime', database_name);
END
$database_access$;
