CREATE SCHEMA platform;
CREATE SCHEMA directory;
CREATE SCHEMA blood;
CREATE SCHEMA outbox;

CREATE TABLE platform.person (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE platform.identity_link (
  id uuid PRIMARY KEY,
  person_id uuid NOT NULL REFERENCES platform.person(id),
  issuer text NOT NULL,
  subject text NOT NULL,
  UNIQUE (issuer, subject)
);

CREATE TABLE platform.organisation (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  type text NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'inactive'))
);

CREATE TABLE platform.membership (
  id uuid PRIMARY KEY,
  person_id uuid NOT NULL REFERENCES platform.person(id),
  organisation_id uuid NOT NULL REFERENCES platform.organisation(id),
  role text NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'inactive')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

CREATE TABLE directory.facility (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES platform.organisation(id),
  name text NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'inactive'))
);

CREATE TABLE blood.request (
  id uuid PRIMARY KEY,
  patient_person_id uuid NOT NULL REFERENCES platform.person(id),
  hospital_facility_id uuid NOT NULL REFERENCES directory.facility(id),
  receiving_organisation_id uuid NOT NULL REFERENCES platform.organisation(id),
  status text NOT NULL CHECK (status IN (
    'submitted', 'acknowledged', 'coordinating', 'ready_for_collection',
    'closed', 'cancelled', 'expired'
  )),
  version integer NOT NULL CHECK (version > 0),
  submission_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (patient_person_id, submission_key)
);

CREATE TABLE blood.assignment (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES blood.request(id),
  membership_id uuid NOT NULL REFERENCES platform.membership(id),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  CHECK (ended_at IS NULL OR ended_at >= assigned_at)
);

CREATE TABLE blood.transition (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES blood.request(id),
  sequence integer NOT NULL CHECK (sequence > 0),
  actor_person_id uuid NOT NULL REFERENCES platform.person(id),
  actor_membership_id uuid REFERENCES platform.membership(id),
  previous_status text,
  next_status text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  reason text,
  UNIQUE (request_id, sequence)
);

CREATE TABLE outbox.event (
  id uuid PRIMARY KEY,
  aggregate_id uuid NOT NULL REFERENCES blood.request(id),
  aggregate_version integer NOT NULL CHECK (aggregate_version > 0),
  event_type text NOT NULL,
  schema_version integer NOT NULL CHECK (schema_version > 0),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);

CREATE INDEX request_service_queue ON blood.request(receiving_organisation_id, created_at);
CREATE INDEX request_patient_history ON blood.request(patient_person_id, created_at);
CREATE INDEX outbox_pending ON outbox.event(created_at) WHERE published_at IS NULL;
