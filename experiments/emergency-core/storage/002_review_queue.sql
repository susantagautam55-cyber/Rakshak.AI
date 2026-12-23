CREATE TABLE IF NOT EXISTS synthetic_review_items (
  id BIGSERIAL PRIMARY KEY,
  source_topic TEXT NOT NULL,
  source_partition INTEGER NOT NULL CHECK (source_partition >= 0),
  source_offset TEXT NOT NULL,
  payload TEXT NOT NULL,
  classification TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source_topic, source_partition, source_offset),
  CONSTRAINT synthetic_review_items_source_topic_limit CHECK (
    char_length(source_topic) BETWEEN 1 AND 249 AND source_topic ~ '^[A-Za-z0-9._-]+$'
  ),
  CONSTRAINT synthetic_review_items_source_offset_limit CHECK (
    source_offset ~ '^(0|[1-9][0-9]{0,18})$' AND source_offset::numeric <= 9223372036854775807
  ),
  CONSTRAINT synthetic_review_items_payload_limit CHECK (octet_length(payload) BETWEEN 1 AND 262144),
  CONSTRAINT synthetic_review_items_classification_limit CHECK (
    char_length(classification) BETWEEN 1 AND 64 AND classification ~ '^[A-Za-z0-9._-]+$'
  )
);
CREATE TABLE IF NOT EXISTS synthetic_review_decisions (
  id BIGSERIAL PRIMARY KEY,
  item_id BIGINT NOT NULL REFERENCES synthetic_review_items(id),
  reviewer TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved','rejected')),
  reason TEXT NOT NULL,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (item_id),
  CONSTRAINT synthetic_review_decisions_reviewer_limit CHECK (
    char_length(reviewer) BETWEEN 1 AND 120 AND reviewer = btrim(reviewer) AND
    reviewer !~ '[[:cntrl:]]' AND octet_length(reviewer) <= 120
  ),
  CONSTRAINT synthetic_review_decisions_reason_limit CHECK (
    char_length(reason) BETWEEN 1 AND 1000 AND reason = btrim(reason) AND
    reason !~ '[[:cntrl:]]' AND octet_length(reason) <= 1000
  )
);
