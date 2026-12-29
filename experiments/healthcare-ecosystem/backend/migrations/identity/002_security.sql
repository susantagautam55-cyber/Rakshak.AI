DO $roles$
BEGIN
  CREATE ROLE rakshak_identity_resolver NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_identity_lookup_owner NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_identity_session_manager NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

GRANT USAGE ON SCHEMA platform TO rakshak_identity_resolver;
GRANT USAGE, CREATE ON SCHEMA platform TO rakshak_identity_lookup_owner;
GRANT SELECT (id, person_id, issuer, subject, status)
  ON platform.identity_link TO rakshak_identity_lookup_owner;
GRANT SELECT (id, access_status)
  ON platform.person TO rakshak_identity_lookup_owner;
GRANT rakshak_identity_lookup_owner TO CURRENT_USER;

SET ROLE rakshak_identity_lookup_owner;
CREATE OR REPLACE FUNCTION platform.resolve_active_identity(p_issuer text, p_subject text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT identity_link.person_id
  FROM platform.identity_link AS identity_link
  JOIN platform.person AS person
    ON person.id = identity_link.person_id
  WHERE identity_link.issuer = p_issuer
    AND identity_link.subject = p_subject
    AND identity_link.status = 'active'
    AND person.access_status = 'active'
  LIMIT 1
$function$;
RESET ROLE;

REVOKE CREATE ON SCHEMA platform FROM rakshak_identity_lookup_owner;
REVOKE rakshak_identity_lookup_owner FROM CURRENT_USER;
REVOKE ALL ON FUNCTION platform.resolve_active_identity(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.resolve_active_identity(text, text)
  TO rakshak_identity_resolver;

GRANT USAGE ON SCHEMA platform TO rakshak_identity_session_manager;
GRANT SELECT (id, identity_link_id, person_id, token_hash, csrf_token_hash,
              last_seen_at, idle_expires_at, absolute_expires_at, revoked_at,
              revocation_reason, replaced_by_session_id)
  ON platform.app_session TO rakshak_identity_session_manager;
GRANT INSERT (id, identity_link_id, person_id, token_hash, csrf_token_hash,
              created_at, last_seen_at, idle_expires_at, absolute_expires_at)
  ON platform.app_session TO rakshak_identity_session_manager;
GRANT UPDATE (last_seen_at, idle_expires_at, revoked_at, revocation_reason,
              replaced_by_session_id)
  ON platform.app_session TO rakshak_identity_session_manager;
GRANT SELECT (id, person_id, issuer, subject, status)
  ON platform.identity_link TO rakshak_identity_session_manager;
GRANT SELECT (id, access_status)
  ON platform.person TO rakshak_identity_session_manager;
GRANT INSERT (id, session_id, person_id, event_type, reason, occurred_at,
              replaced_by_session_id)
  ON platform.session_event TO rakshak_identity_session_manager;

DO $roles$
BEGIN
  CREATE ROLE rakshak_identity_runtime NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;
GRANT rakshak_identity_resolver, rakshak_identity_session_manager
  TO rakshak_identity_runtime;


DO $database_access$
DECLARE
  database_name text := current_database();
  migration_operator text := session_user;
BEGIN
  EXECUTE format('REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', database_name);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', database_name, migration_operator);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO rakshak_identity_runtime', database_name);
END
$database_access$;
