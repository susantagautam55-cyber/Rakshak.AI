-- Synthetic simulation only. Apply explicitly in a disposable database.
BEGIN;
CREATE TABLE synthetic_worker_events (
  event_id varchar(80) PRIMARY KEY,
  payload jsonb NOT NULL,
  is_simulated boolean NOT NULL DEFAULT true CHECK (is_simulated),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE synthetic_worker_outbox (
  event_id varchar(80) NOT NULL REFERENCES synthetic_worker_events(event_id),
  stage_index integer NOT NULL CHECK (stage_index BETWEEN 0 AND 3),
  topic text NOT NULL CHECK (topic IN ('decoded.events','incidents','dispatch.commands','telemetry')),
  payload jsonb NOT NULL,
  published_at timestamptz,
  is_simulated boolean NOT NULL DEFAULT true CHECK (is_simulated),
  PRIMARY KEY (event_id, stage_index),
  UNIQUE (event_id, topic)
);
COMMIT;
