-- Synthetic-only worker ledger and outbox. Apply after 001 in disposable databases.
BEGIN;
CREATE TABLE IF NOT EXISTS synthetic_worker_events (
  event_id varchar(80) PRIMARY KEY,
  payload jsonb NOT NULL,
  is_simulated boolean NOT NULL DEFAULT true CHECK (is_simulated)
);
CREATE TABLE IF NOT EXISTS synthetic_worker_outbox (
  event_id varchar(80) NOT NULL REFERENCES synthetic_worker_events(event_id),
  stage_index smallint NOT NULL CHECK (stage_index BETWEEN 0 AND 3),
  topic text NOT NULL,
  payload jsonb NOT NULL,
  published_at timestamptz,
  PRIMARY KEY (event_id, stage_index)
);
COMMIT;
