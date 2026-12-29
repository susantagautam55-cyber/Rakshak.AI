CREATE SCHEMA platform;
CREATE SCHEMA directory;

CREATE TABLE platform.organisation (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  type text NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'inactive'))
);

CREATE TABLE platform.membership (
  id uuid PRIMARY KEY,
  person_id uuid NOT NULL,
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

CREATE INDEX membership_person_status
  ON platform.membership(person_id, status, organisation_id);
CREATE INDEX membership_organisation_status
  ON platform.membership(organisation_id, status, role);
CREATE INDEX facility_organisation_status
  ON directory.facility(organisation_id, status);

-- person_id is an opaque reference into the identity database.
-- No cross-database foreign key is possible or intended.
