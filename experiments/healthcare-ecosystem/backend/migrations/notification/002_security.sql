DO $roles$
BEGIN
  CREATE ROLE rakshak_notification_worker NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_notification_recipient NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_notification_worker_runtime NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

DO $roles$
BEGIN
  CREATE ROLE rakshak_notification_recipient_runtime NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$roles$;

GRANT USAGE ON SCHEMA notification
  TO rakshak_notification_worker, rakshak_notification_recipient;

GRANT INSERT (
  id, request_id, recipient_person_id, event_id, channel, purpose, status
) ON notification.attempt TO rakshak_notification_worker;
GRANT SELECT (id, status)
  ON notification.attempt TO rakshak_notification_worker;
GRANT UPDATE (status, attempted_at)
  ON notification.attempt TO rakshak_notification_worker;

ALTER TABLE notification.attempt ENABLE ROW LEVEL SECURITY;
CREATE POLICY notification_worker_insert
  ON notification.attempt FOR INSERT TO rakshak_notification_worker
  WITH CHECK (status = 'planned' AND channel = 'in_app');
CREATE POLICY notification_worker_read
  ON notification.attempt FOR SELECT TO rakshak_notification_worker
  USING (true);
CREATE POLICY notification_worker_outcome
  ON notification.attempt FOR UPDATE TO rakshak_notification_worker
  USING (status = 'planned')
  WITH CHECK (status IN ('sent', 'failed') AND attempted_at IS NOT NULL);

GRANT SELECT (
  id, request_id, recipient_person_id, purpose, channel, status, attempted_at
) ON notification.attempt TO rakshak_notification_recipient;
GRANT SELECT (attempt_id, recipient_person_id, read_at)
  ON notification.read_receipt TO rakshak_notification_recipient;
GRANT INSERT (attempt_id, recipient_person_id)
  ON notification.read_receipt TO rakshak_notification_recipient;

ALTER TABLE notification.read_receipt ENABLE ROW LEVEL SECURITY;
CREATE POLICY notification_recipient_attempt_read
  ON notification.attempt FOR SELECT TO rakshak_notification_recipient
  USING (
    recipient_person_id =
      NULLIF(current_setting('rakshak.person_id', true), '')::uuid
    AND status = 'sent'
    AND channel = 'in_app'
  );
CREATE POLICY notification_recipient_receipt_read
  ON notification.read_receipt FOR SELECT TO rakshak_notification_recipient
  USING (
    recipient_person_id =
      NULLIF(current_setting('rakshak.person_id', true), '')::uuid
  );
CREATE POLICY notification_recipient_receipt_insert
  ON notification.read_receipt FOR INSERT TO rakshak_notification_recipient
  WITH CHECK (
    recipient_person_id =
      NULLIF(current_setting('rakshak.person_id', true), '')::uuid
    AND EXISTS (
      SELECT 1
      FROM notification.attempt AS attempt
      WHERE attempt.id = attempt_id
        AND attempt.recipient_person_id = notification.read_receipt.recipient_person_id
        AND attempt.status = 'sent'
        AND attempt.channel = 'in_app'
    )
  );

GRANT rakshak_notification_worker
  TO rakshak_notification_worker_runtime;
GRANT rakshak_notification_recipient
  TO rakshak_notification_recipient_runtime;

DO $database_access$
DECLARE
  database_name text := current_database();
  migration_operator text := session_user;
BEGIN
  EXECUTE format('REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', database_name);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', database_name, migration_operator);
  EXECUTE format(
    'GRANT CONNECT ON DATABASE %I TO rakshak_notification_worker_runtime',
    database_name
  );
  EXECUTE format(
    'GRANT CONNECT ON DATABASE %I TO rakshak_notification_recipient_runtime',
    database_name
  );
END
$database_access$;
