DO $roles$
BEGIN
  CREATE ROLE rakshak_identity_app LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_organisation_app LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_blood_patient_app LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_blood_coordinator_app LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_blood_hospital_app LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_blood_outbox_app LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

GRANT rakshak_identity_runtime TO rakshak_identity_app;
GRANT rakshak_organisation_runtime TO rakshak_organisation_app;
GRANT rakshak_blood_patient_runtime TO rakshak_blood_patient_app;
GRANT rakshak_blood_coordinator_runtime TO rakshak_blood_coordinator_app;
GRANT rakshak_blood_hospital_runtime TO rakshak_blood_hospital_app;
GRANT rakshak_blood_outbox_publisher_runtime TO rakshak_blood_outbox_app;

-- Set each password out of band with psql \password or a secrets manager.
-- Do not put database passwords in this file or in source control.
