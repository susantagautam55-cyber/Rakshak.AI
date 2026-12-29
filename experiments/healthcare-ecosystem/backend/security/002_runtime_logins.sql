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

DO $roles$
BEGIN
  CREATE ROLE rakshak_notification_recipient_app LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_notification_worker_app LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

ALTER ROLE rakshak_identity_app WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE rakshak_organisation_app WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE rakshak_blood_patient_app WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE rakshak_blood_coordinator_app WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE rakshak_blood_hospital_app WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE rakshak_blood_outbox_app WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE rakshak_notification_recipient_app WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE rakshak_notification_worker_app WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;

REVOKE rakshak_identity_runtime, rakshak_organisation_runtime,
       rakshak_blood_patient_runtime, rakshak_blood_coordinator_runtime,
       rakshak_blood_hospital_runtime, rakshak_blood_outbox_publisher_runtime,
       rakshak_notification_recipient_runtime, rakshak_notification_worker_runtime
  FROM rakshak_identity_app, rakshak_organisation_app, rakshak_blood_patient_app,
       rakshak_blood_coordinator_app, rakshak_blood_hospital_app, rakshak_blood_outbox_app,
       rakshak_notification_recipient_app, rakshak_notification_worker_app;

GRANT rakshak_identity_runtime TO rakshak_identity_app;
GRANT rakshak_organisation_runtime TO rakshak_organisation_app;
GRANT rakshak_blood_patient_runtime TO rakshak_blood_patient_app;
GRANT rakshak_blood_coordinator_runtime TO rakshak_blood_coordinator_app;
GRANT rakshak_blood_hospital_runtime TO rakshak_blood_hospital_app;
GRANT rakshak_blood_outbox_publisher_runtime TO rakshak_blood_outbox_app;
GRANT rakshak_notification_recipient_runtime TO rakshak_notification_recipient_app;
GRANT rakshak_notification_worker_runtime TO rakshak_notification_worker_app;

-- Set each password out of band with psql \password or a secrets manager.
-- Do not put database passwords in this file or in source control.
