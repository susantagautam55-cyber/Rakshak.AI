DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rakshak_rate_limit_manager') THEN
    CREATE ROLE rakshak_rate_limit_manager NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rakshak_rate_limit_owner') THEN
    CREATE ROLE rakshak_rate_limit_owner NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rakshak_session_manager') THEN
    CREATE ROLE rakshak_session_manager NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rakshak_identity_resolver') THEN
    CREATE ROLE rakshak_identity_resolver NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rakshak_identity_lookup_owner') THEN
    CREATE ROLE rakshak_identity_lookup_owner NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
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
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rakshak_outbox_owner') THEN
    CREATE ROLE rakshak_outbox_owner NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS;
  END IF;
END
$roles$;

ALTER ROLE rakshak_rate_limit_manager NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_rate_limit_owner NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_session_manager NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_identity_resolver NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_identity_lookup_owner NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_membership_reader NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_patient_blood NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_coordinator_blood NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_hospital_blood_reader NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_public_content_reader NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_outbox_publisher NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE rakshak_outbox_owner NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS;

GRANT USAGE ON SCHEMA platform TO rakshak_rate_limit_manager;

REVOKE ALL ON SCHEMA platform, directory, blood, outbox, integration, content FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA platform, directory, blood, outbox, integration, content FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA platform, directory, blood, outbox, integration, content FROM PUBLIC;

GRANT USAGE ON SCHEMA platform TO rakshak_rate_limit_owner;
GRANT SELECT (
  key_hash, capacity, refill_window_ms, tokens_remaining, last_refill_at, expires_at
) ON platform.rate_limit_bucket TO rakshak_rate_limit_owner;
GRANT INSERT (
  key_hash, capacity, refill_window_ms, tokens_remaining, last_refill_at, expires_at
) ON platform.rate_limit_bucket TO rakshak_rate_limit_owner;
GRANT UPDATE (
  capacity, refill_window_ms, tokens_remaining, last_refill_at, expires_at
) ON platform.rate_limit_bucket TO rakshak_rate_limit_owner;
GRANT DELETE ON platform.rate_limit_bucket TO rakshak_rate_limit_owner;
GRANT CREATE ON SCHEMA platform TO rakshak_rate_limit_owner;
GRANT rakshak_rate_limit_owner TO CURRENT_USER;
SET ROLE rakshak_rate_limit_owner;

CREATE OR REPLACE FUNCTION platform.consume_rate_limit_bucket(
  p_key_hash bytea,
  p_capacity integer,
  p_window_ms integer
)
RETURNS TABLE (
  allowed boolean,
  tokens_remaining numeric,
  retry_after_ms bigint,
  checked_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_existing_capacity integer;
  v_existing_window_ms integer;
  v_existing_tokens numeric;
  v_last_refill_at timestamptz;
  v_elapsed_ms numeric;
  v_refilled_tokens numeric;
  v_tokens_after numeric;
  v_allowed boolean;
  v_retry_after_ms bigint;
BEGIN
  IF p_key_hash IS NULL OR octet_length(p_key_hash) <> 32 THEN
    RAISE EXCEPTION 'INVALID_RATE_LIMIT_KEY' USING ERRCODE = '22023';
  END IF;

  IF p_capacity IS NULL OR p_capacity < 1 OR p_capacity > 1000000 OR
      p_window_ms IS NULL OR p_window_ms < 1 OR p_window_ms > 86400000 THEN
    RAISE EXCEPTION 'INVALID_RATE_LIMIT_POLICY' USING ERRCODE = '22023';
  END IF;

  DELETE FROM platform.rate_limit_bucket AS expired
  WHERE expired.key_hash IN (
    SELECT stale.key_hash
    FROM platform.rate_limit_bucket AS stale
    WHERE stale.expires_at <= v_now
    ORDER BY stale.expires_at
    LIMIT 25
    FOR UPDATE SKIP LOCKED
  );

  INSERT INTO platform.rate_limit_bucket (
    key_hash, capacity, refill_window_ms, tokens_remaining,
    last_refill_at, expires_at
  )
  VALUES (
    p_key_hash, p_capacity, p_window_ms, p_capacity,
    v_now, v_now + (p_window_ms * interval '1 millisecond')
  )
  ON CONFLICT (key_hash) DO NOTHING;

  SELECT bucket.capacity, bucket.refill_window_ms,
         bucket.tokens_remaining, bucket.last_refill_at
  INTO v_existing_capacity, v_existing_window_ms,
       v_existing_tokens, v_last_refill_at
  FROM platform.rate_limit_bucket AS bucket
  WHERE bucket.key_hash = p_key_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RATE_LIMIT_BUCKET_UNAVAILABLE';
  END IF;

  v_now := clock_timestamp();
  v_elapsed_ms := GREATEST(
    0::numeric,
    extract(epoch FROM (v_now - v_last_refill_at)) * 1000
  );
  v_refilled_tokens := LEAST(
    v_existing_capacity::numeric,
    v_existing_tokens +
      (v_elapsed_ms * v_existing_capacity / v_existing_window_ms)
  );
  v_refilled_tokens := LEAST(p_capacity::numeric, v_refilled_tokens);
  v_allowed := v_refilled_tokens >= 1;

  IF v_allowed THEN
    v_tokens_after := v_refilled_tokens - 1;
    v_retry_after_ms := 0;
  ELSE
    v_tokens_after := v_refilled_tokens;
    v_retry_after_ms := CEIL(
      ((1 - v_tokens_after) * p_window_ms) / p_capacity
    )::bigint;
  END IF;

  UPDATE platform.rate_limit_bucket
  SET capacity = p_capacity,
      refill_window_ms = p_window_ms,
      tokens_remaining = v_tokens_after,
      last_refill_at = v_now,
      expires_at = v_now + (p_window_ms * interval '1 millisecond')
  WHERE key_hash = p_key_hash;

  RETURN QUERY SELECT v_allowed, v_tokens_after, v_retry_after_ms, v_now;
END
$function$;

REVOKE ALL ON FUNCTION platform.consume_rate_limit_bucket(bytea, integer, integer) FROM PUBLIC;
RESET ROLE;
REVOKE CREATE ON SCHEMA platform FROM rakshak_rate_limit_owner;
REVOKE rakshak_rate_limit_owner FROM CURRENT_USER;
GRANT EXECUTE ON FUNCTION platform.consume_rate_limit_bucket(bytea, integer, integer)
  TO rakshak_rate_limit_manager;

GRANT USAGE ON SCHEMA platform TO rakshak_session_manager;
GRANT SELECT (id, person_id, issuer, subject, status)
  ON platform.identity_link TO rakshak_session_manager;
GRANT SELECT (id, access_status)
  ON platform.person TO rakshak_session_manager;
GRANT SELECT (
  id, identity_link_id, person_id, token_hash, csrf_token_hash, created_at, last_seen_at,
  idle_expires_at, absolute_expires_at, revoked_at, revocation_reason,
  replaced_by_session_id
) ON platform.app_session TO rakshak_session_manager;
GRANT INSERT (
  id, identity_link_id, person_id, token_hash, csrf_token_hash, created_at, last_seen_at,
  idle_expires_at, absolute_expires_at
) ON platform.app_session TO rakshak_session_manager;
GRANT UPDATE (
  last_seen_at, idle_expires_at, revoked_at, revocation_reason,
  replaced_by_session_id
) ON platform.app_session TO rakshak_session_manager;
GRANT INSERT (
  id, session_id, person_id, event_type, reason, occurred_at,
  replaced_by_session_id
) ON platform.session_event TO rakshak_session_manager;

GRANT USAGE ON SCHEMA platform, directory TO rakshak_membership_reader, rakshak_identity_resolver;
GRANT rakshak_membership_reader TO rakshak_identity_resolver;

GRANT USAGE ON SCHEMA platform TO rakshak_identity_lookup_owner;
GRANT SELECT (person_id, issuer, subject, status)
  ON platform.identity_link TO rakshak_identity_lookup_owner;
GRANT SELECT (id, access_status)
  ON platform.person TO rakshak_identity_lookup_owner;
GRANT CREATE ON SCHEMA platform TO rakshak_identity_lookup_owner;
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

REVOKE ALL ON FUNCTION platform.resolve_active_identity(text, text) FROM PUBLIC;
RESET ROLE;
REVOKE CREATE ON SCHEMA platform FROM rakshak_identity_lookup_owner;
REVOKE rakshak_identity_lookup_owner FROM CURRENT_USER;
GRANT EXECUTE ON FUNCTION platform.resolve_active_identity(text, text)
  TO rakshak_identity_resolver;
REVOKE SELECT (person_id, issuer, subject, status)
  ON platform.identity_link FROM rakshak_identity_resolver;
REVOKE SELECT (id, access_status)
  ON platform.person FROM rakshak_identity_resolver;
GRANT SELECT (id, person_id, organisation_id, role, status, starts_at, ends_at)
  ON platform.membership TO rakshak_membership_reader;
GRANT SELECT (id, status, name, type)
  ON platform.organisation TO rakshak_membership_reader;
GRANT SELECT (id, organisation_id, status, name)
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
GRANT SELECT (id, kind, title, body, state, published_at, ends_at)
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
GRANT USAGE, CREATE ON SCHEMA outbox TO rakshak_outbox_owner;
GRANT SELECT (
  id, aggregate_id, aggregate_version, event_type, schema_version,
  payload, created_at, published_at
), UPDATE (published_at) ON outbox.event TO rakshak_outbox_owner;
GRANT rakshak_outbox_owner TO CURRENT_USER;
SET ROLE rakshak_outbox_owner;

CREATE OR REPLACE FUNCTION outbox.claim_pending(p_limit integer)
RETURNS TABLE (
  id uuid,
  aggregate_id uuid,
  aggregate_version integer,
  event_type text,
  schema_version integer,
  payload jsonb,
  created_at timestamptz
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
  WHERE id = p_event_id
    AND published_at IS NULL;
  RETURN FOUND;
END
$function$;

REVOKE ALL ON FUNCTION outbox.claim_pending(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION outbox.mark_published(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION outbox.claim_pending(integer), outbox.mark_published(uuid)
  TO rakshak_outbox_publisher;

RESET ROLE;
REVOKE CREATE ON SCHEMA outbox FROM rakshak_outbox_owner;
REVOKE rakshak_outbox_owner FROM CURRENT_USER;

ALTER TABLE platform.membership ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rakshak_membership_own_person ON platform.membership;
CREATE POLICY rakshak_membership_own_person ON platform.membership
  FOR SELECT TO rakshak_membership_reader
  USING (
    person_id = NULLIF(current_setting('rakshak.person_id', true), '')::uuid
  );

ALTER TABLE blood.request ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rakshak_patient_request_read ON blood.request;
CREATE POLICY rakshak_patient_request_read ON blood.request
  FOR SELECT TO rakshak_patient_blood
  USING (
    patient_person_id = NULLIF(current_setting('rakshak.person_id', true), '')::uuid
  );
DROP POLICY IF EXISTS rakshak_patient_request_insert ON blood.request;
CREATE POLICY rakshak_patient_request_insert ON blood.request
  FOR INSERT TO rakshak_patient_blood
  WITH CHECK (
    patient_person_id = NULLIF(current_setting('rakshak.person_id', true), '')::uuid
    AND status = 'submitted'
    AND version = 1
  );
DROP POLICY IF EXISTS rakshak_coordinator_request_read ON blood.request;
CREATE POLICY rakshak_coordinator_request_read ON blood.request
  FOR SELECT TO rakshak_coordinator_blood
  USING (
    receiving_organisation_id = NULLIF(current_setting('rakshak.organisation_id', true), '')::uuid
  );
DROP POLICY IF EXISTS rakshak_coordinator_request_update ON blood.request;
CREATE POLICY rakshak_coordinator_request_update ON blood.request
  FOR UPDATE TO rakshak_coordinator_blood
  USING (
    receiving_organisation_id = NULLIF(current_setting('rakshak.organisation_id', true), '')::uuid
  )
  WITH CHECK (
    receiving_organisation_id = NULLIF(current_setting('rakshak.organisation_id', true), '')::uuid
  );
DROP POLICY IF EXISTS rakshak_hospital_request_read ON blood.request;
CREATE POLICY rakshak_hospital_request_read ON blood.request
  FOR SELECT TO rakshak_hospital_blood_reader
  USING (
    hospital_facility_id = NULLIF(current_setting('rakshak.facility_id', true), '')::uuid
  );

ALTER TABLE blood.transition ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rakshak_patient_transition_read ON blood.transition;
CREATE POLICY rakshak_patient_transition_read ON blood.transition
  FOR SELECT TO rakshak_patient_blood
  USING (EXISTS (SELECT 1 FROM blood.request WHERE blood.request.id = request_id));
DROP POLICY IF EXISTS rakshak_patient_transition_insert ON blood.transition;
CREATE POLICY rakshak_patient_transition_insert ON blood.transition
  FOR INSERT TO rakshak_patient_blood
  WITH CHECK (
    actor_person_id = NULLIF(current_setting('rakshak.person_id', true), '')::uuid
    AND actor_membership_id IS NULL
    AND sequence = 1
    AND previous_status IS NULL
    AND next_status = 'submitted'
    AND EXISTS (
      SELECT 1 FROM blood.request
      WHERE blood.request.id = request_id
        AND blood.request.status = 'submitted'
        AND blood.request.version = 1
    )
  );
DROP POLICY IF EXISTS rakshak_coordinator_transition_read ON blood.transition;
CREATE POLICY rakshak_coordinator_transition_read ON blood.transition
  FOR SELECT TO rakshak_coordinator_blood
  USING (EXISTS (SELECT 1 FROM blood.request WHERE blood.request.id = request_id));
DROP POLICY IF EXISTS rakshak_coordinator_transition_insert ON blood.transition;
CREATE POLICY rakshak_coordinator_transition_insert ON blood.transition
  FOR INSERT TO rakshak_coordinator_blood
  WITH CHECK (
    actor_person_id = NULLIF(current_setting('rakshak.person_id', true), '')::uuid
    AND actor_membership_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM blood.request
      WHERE blood.request.id = request_id
        AND blood.request.receiving_organisation_id =
          NULLIF(current_setting('rakshak.organisation_id', true), '')::uuid
    )
    AND EXISTS (
      SELECT 1 FROM platform.membership
      WHERE platform.membership.id = actor_membership_id
        AND platform.membership.person_id = actor_person_id
        AND platform.membership.organisation_id =
          NULLIF(current_setting('rakshak.organisation_id', true), '')::uuid
        AND platform.membership.role = 'coordinator'
        AND platform.membership.status = 'active'
        AND platform.membership.starts_at <= now()
        AND (platform.membership.ends_at IS NULL OR platform.membership.ends_at > now())
    )
  );
DROP POLICY IF EXISTS rakshak_hospital_transition_read ON blood.transition;
CREATE POLICY rakshak_hospital_transition_read ON blood.transition
  FOR SELECT TO rakshak_hospital_blood_reader
  USING (EXISTS (SELECT 1 FROM blood.request WHERE blood.request.id = request_id));

ALTER TABLE outbox.event ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rakshak_patient_outbox_insert ON outbox.event;
CREATE POLICY rakshak_patient_outbox_insert ON outbox.event
  FOR INSERT TO rakshak_patient_blood
  WITH CHECK (
    event_type = 'healthcare.blood.request.submitted'
    AND schema_version = 1
    AND aggregate_version = 1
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
DROP POLICY IF EXISTS rakshak_coordinator_outbox_insert ON outbox.event;
CREATE POLICY rakshak_coordinator_outbox_insert ON outbox.event
  FOR INSERT TO rakshak_coordinator_blood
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
          SELECT 1 FROM platform.membership
          WHERE platform.membership.person_id =
            NULLIF(current_setting('rakshak.person_id', true), '')::uuid
            AND platform.membership.organisation_id =
              blood.request.receiving_organisation_id
            AND platform.membership.role = 'coordinator'
            AND platform.membership.status = 'active'
            AND platform.membership.starts_at <= now()
            AND (platform.membership.ends_at IS NULL OR platform.membership.ends_at > now())
        )
    )
  );
DROP POLICY IF EXISTS rakshak_outbox_pending_read ON outbox.event;
CREATE POLICY rakshak_outbox_pending_read ON outbox.event
  FOR SELECT TO rakshak_outbox_publisher
  USING (published_at IS NULL);
DROP POLICY IF EXISTS rakshak_outbox_mark_published ON outbox.event;

GRANT USAGE ON SCHEMA audit_outbox
  TO rakshak_session_manager, rakshak_patient_blood, rakshak_coordinator_blood;
GRANT INSERT (
  id, event_type, source_event_id, actor_type, actor_person_id,
  resource_type, resource_id, operation, outcome, reason_code,
  correlation_id, occurred_at
) ON audit_outbox.event
  TO rakshak_session_manager, rakshak_patient_blood, rakshak_coordinator_blood;

DROP POLICY IF EXISTS rakshak_identity_session_audit_insert ON audit_outbox.event;
CREATE POLICY rakshak_identity_session_audit_insert ON audit_outbox.event
  FOR INSERT TO rakshak_session_manager
  WITH CHECK (
    actor_type = 'person'
    AND actor_person_id IS NOT NULL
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

DROP POLICY IF EXISTS rakshak_patient_blood_audit_insert ON audit_outbox.event;
CREATE POLICY rakshak_patient_blood_audit_insert ON audit_outbox.event
  FOR INSERT TO rakshak_patient_blood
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

DROP POLICY IF EXISTS rakshak_coordinator_blood_audit_insert ON audit_outbox.event;
CREATE POLICY rakshak_coordinator_blood_audit_insert ON audit_outbox.event
  FOR INSERT TO rakshak_coordinator_blood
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


DO $roles$
BEGIN
  CREATE ROLE rakshak_audit_check_owner
    NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

ALTER ROLE rakshak_audit_check_owner
  NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

GRANT USAGE ON SCHEMA platform, blood, outbox, audit_outbox
  TO rakshak_audit_check_owner;
GRANT SELECT (id, session_id, person_id, event_type, reason, occurred_at)
  ON platform.session_event TO rakshak_audit_check_owner;
GRANT SELECT (id, aggregate_id, aggregate_version, event_type, schema_version, payload)
  ON outbox.event TO rakshak_audit_check_owner;
GRANT SELECT (request_id, sequence, actor_person_id, previous_status, next_status)
  ON blood.transition TO rakshak_audit_check_owner;
GRANT CREATE ON SCHEMA audit_outbox TO rakshak_audit_check_owner;

DROP POLICY IF EXISTS rakshak_audit_check_source_read ON outbox.event;
CREATE POLICY rakshak_audit_check_source_read ON outbox.event
  FOR SELECT TO rakshak_audit_check_owner USING (true);
DROP POLICY IF EXISTS rakshak_audit_check_transition_read ON blood.transition;
CREATE POLICY rakshak_audit_check_transition_read ON blood.transition
  FOR SELECT TO rakshak_audit_check_owner USING (true);

GRANT rakshak_audit_check_owner TO CURRENT_USER;
SET ROLE rakshak_audit_check_owner;

CREATE OR REPLACE FUNCTION audit_outbox.is_valid_session_event(
  p_source_event_id uuid,
  p_resource_id uuid,
  p_actor_person_id uuid,
  p_event_type text,
  p_operation text,
  p_reason_code text,
  p_occurred_at timestamptz
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM platform.session_event AS source_event
    WHERE source_event.id = p_source_event_id
      AND source_event.session_id = p_resource_id
      AND source_event.person_id = p_actor_person_id
      AND source_event.occurred_at = p_occurred_at
      AND (
        (
          p_event_type = 'identity.session.created'
          AND p_operation = 'create'
          AND p_reason_code = 'sign_in'
          AND source_event.event_type = 'created'
          AND source_event.reason = 'sign_in'
        )
        OR
        (
          p_event_type = 'identity.session.rotated'
          AND p_operation = 'rotate'
          AND p_reason_code = 'rotation'
          AND source_event.event_type = 'rotated'
          AND source_event.reason = 'rotation'
        )
        OR
        (
          p_event_type = 'identity.session.revoked'
          AND p_operation = 'revoke'
          AND p_reason_code IN ('logout', 'account_recovery', 'security_action')
          AND source_event.event_type = 'revoked'
          AND source_event.reason = p_reason_code
        )
      )
  )
$function$;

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

REVOKE ALL ON FUNCTION audit_outbox.is_valid_session_event(
  uuid, uuid, uuid, text, text, text, timestamptz
) FROM PUBLIC;
REVOKE ALL ON FUNCTION audit_outbox.is_valid_blood_source_event(
  uuid, uuid, uuid, text, text, text
) FROM PUBLIC;

RESET ROLE;
REVOKE CREATE ON SCHEMA audit_outbox FROM rakshak_audit_check_owner;
REVOKE rakshak_audit_check_owner FROM CURRENT_USER;

GRANT EXECUTE ON FUNCTION audit_outbox.is_valid_session_event(
  uuid, uuid, uuid, text, text, text, timestamptz
) TO rakshak_session_manager;
GRANT EXECUTE ON FUNCTION audit_outbox.is_valid_blood_source_event(
  uuid, uuid, uuid, text, text, text
) TO rakshak_patient_blood, rakshak_coordinator_blood;

DROP POLICY IF EXISTS rakshak_identity_session_audit_insert ON audit_outbox.event;
CREATE POLICY rakshak_identity_session_audit_insert ON audit_outbox.event
  FOR INSERT TO rakshak_session_manager
  WITH CHECK (
    actor_type = 'person'
    AND actor_person_id IS NOT NULL
    AND resource_type = 'app_session'
    AND outcome = 'success'
    AND audit_outbox.is_valid_session_event(
      source_event_id, resource_id, actor_person_id,
      event_type, operation, reason_code, occurred_at
    )
  );

DROP POLICY IF EXISTS rakshak_patient_blood_audit_insert ON audit_outbox.event;
CREATE POLICY rakshak_patient_blood_audit_insert ON audit_outbox.event
  FOR INSERT TO rakshak_patient_blood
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

DROP POLICY IF EXISTS rakshak_coordinator_blood_audit_insert ON audit_outbox.event;
CREATE POLICY rakshak_coordinator_blood_audit_insert ON audit_outbox.event
  FOR INSERT TO rakshak_coordinator_blood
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


DO $roles$
BEGIN
  CREATE ROLE rakshak_audit_check_owner
    NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

ALTER ROLE rakshak_audit_check_owner
  NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

GRANT USAGE ON SCHEMA platform, blood, outbox, audit_outbox
  TO rakshak_audit_check_owner;
GRANT SELECT (id, session_id, person_id, event_type, reason, occurred_at)
  ON platform.session_event TO rakshak_audit_check_owner;
GRANT SELECT (id, aggregate_id, aggregate_version, event_type, schema_version, payload)
  ON outbox.event TO rakshak_audit_check_owner;
GRANT SELECT (request_id, sequence, actor_person_id, previous_status, next_status)
  ON blood.transition TO rakshak_audit_check_owner;
GRANT CREATE ON SCHEMA audit_outbox TO rakshak_audit_check_owner;

DROP POLICY IF EXISTS rakshak_audit_check_source_read ON outbox.event;
CREATE POLICY rakshak_audit_check_source_read ON outbox.event
  FOR SELECT TO rakshak_audit_check_owner USING (true);
DROP POLICY IF EXISTS rakshak_audit_check_transition_read ON blood.transition;
CREATE POLICY rakshak_audit_check_transition_read ON blood.transition
  FOR SELECT TO rakshak_audit_check_owner USING (true);

GRANT rakshak_audit_check_owner TO CURRENT_USER;
SET ROLE rakshak_audit_check_owner;

CREATE OR REPLACE FUNCTION audit_outbox.is_valid_session_event(
  p_source_event_id uuid,
  p_resource_id uuid,
  p_actor_person_id uuid,
  p_event_type text,
  p_operation text,
  p_reason_code text,
  p_occurred_at timestamptz
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM platform.session_event AS source_event
    WHERE source_event.id = p_source_event_id
      AND source_event.session_id = p_resource_id
      AND source_event.person_id = p_actor_person_id
      AND source_event.occurred_at = p_occurred_at
      AND (
        (
          p_event_type = 'identity.session.created'
          AND p_operation = 'create'
          AND p_reason_code = 'sign_in'
          AND source_event.event_type = 'created'
          AND source_event.reason = 'sign_in'
        )
        OR
        (
          p_event_type = 'identity.session.rotated'
          AND p_operation = 'rotate'
          AND p_reason_code = 'rotation'
          AND source_event.event_type = 'rotated'
          AND source_event.reason = 'rotation'
        )
        OR
        (
          p_event_type = 'identity.session.revoked'
          AND p_operation = 'revoke'
          AND p_reason_code IN ('logout', 'account_recovery', 'security_action')
          AND source_event.event_type = 'revoked'
          AND source_event.reason = p_reason_code
        )
      )
  )
$function$;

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

REVOKE ALL ON FUNCTION audit_outbox.is_valid_session_event(
  uuid, uuid, uuid, text, text, text, timestamptz
) FROM PUBLIC;
REVOKE ALL ON FUNCTION audit_outbox.is_valid_blood_source_event(
  uuid, uuid, uuid, text, text, text
) FROM PUBLIC;

RESET ROLE;
REVOKE CREATE ON SCHEMA audit_outbox FROM rakshak_audit_check_owner;
REVOKE rakshak_audit_check_owner FROM CURRENT_USER;

GRANT EXECUTE ON FUNCTION audit_outbox.is_valid_session_event(
  uuid, uuid, uuid, text, text, text, timestamptz
) TO rakshak_session_manager;
GRANT EXECUTE ON FUNCTION audit_outbox.is_valid_blood_source_event(
  uuid, uuid, uuid, text, text, text
) TO rakshak_patient_blood, rakshak_coordinator_blood;

DROP POLICY IF EXISTS rakshak_identity_session_audit_insert ON audit_outbox.event;
CREATE POLICY rakshak_identity_session_audit_insert ON audit_outbox.event
  FOR INSERT TO rakshak_session_manager
  WITH CHECK (
    actor_type = 'person'
    AND actor_person_id IS NOT NULL
    AND resource_type = 'app_session'
    AND outcome = 'success'
    AND audit_outbox.is_valid_session_event(
      source_event_id, resource_id, actor_person_id,
      event_type, operation, reason_code, occurred_at
    )
  );

DROP POLICY IF EXISTS rakshak_patient_blood_audit_insert ON audit_outbox.event;
CREATE POLICY rakshak_patient_blood_audit_insert ON audit_outbox.event
  FOR INSERT TO rakshak_patient_blood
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

DROP POLICY IF EXISTS rakshak_coordinator_blood_audit_insert ON audit_outbox.event;
CREATE POLICY rakshak_coordinator_blood_audit_insert ON audit_outbox.event
  FOR INSERT TO rakshak_coordinator_blood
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
