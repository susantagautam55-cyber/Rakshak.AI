-- PostgreSQL design for synthetic simulation only.
-- Not applied automatically; no live dispatch or patient data.
BEGIN;
CREATE TABLE synthetic_incidents (
  incident_id varchar(80) PRIMARY KEY,
  status text NOT NULL CHECK (status IN ('detected','under_review','confirmed','dismissed','resolved')),
  rule_version text NOT NULL,
  last_event_id varchar(80) NOT NULL,
  updated_at timestamptz NOT NULL,
  revision bigint NOT NULL CHECK (revision > 0),
  is_simulated boolean NOT NULL DEFAULT true CHECK (is_simulated)
);
CREATE TABLE synthetic_incident_history (
  incident_id varchar(80) NOT NULL REFERENCES synthetic_incidents(incident_id),
  event_id varchar(80) NOT NULL,
  revision bigint NOT NULL CHECK (revision > 0),
  from_status text CHECK (from_status IN ('detected','under_review','confirmed','dismissed','resolved')),
  to_status text NOT NULL CHECK (to_status IN ('detected','under_review','confirmed','dismissed','resolved')),
  occurred_at timestamptz NOT NULL,
  actor text NOT NULL,
  reason text NOT NULL,
  rule_version text NOT NULL,
  command jsonb NOT NULL,
  is_simulated boolean NOT NULL DEFAULT true CHECK (is_simulated),
  PRIMARY KEY (incident_id, event_id),
  UNIQUE (incident_id, revision)
);
COMMIT;
