CREATE TABLE IF NOT EXISTS synthetic_review_items (
  id BIGSERIAL PRIMARY KEY,
  source_topic TEXT NOT NULL CHECK (char_length(source_topic) BETWEEN 1 AND 249 AND source_topic ~ '^[A-Za-z0-9._-]+$'),
  source_partition INTEGER NOT NULL CHECK (source_partition >= 0),
  source_offset TEXT NOT NULL CHECK (
    source_offset ~ '^(0|[1-9][0-9]{0,18})$' AND
    source_offset::numeric <= 9223372036854775807
  ),
  payload TEXT NOT NULL CHECK (octet_length(payload) BETWEEN 1 AND 262144),
  classification TEXT NOT NULL CHECK (char_length(classification) BETWEEN 1 AND 64 AND classification ~ '^[A-Za-z0-9._-]+$'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source_topic, source_partition, source_offset)
);
CREATE TABLE IF NOT EXISTS synthetic_review_decisions (
  id BIGSERIAL PRIMARY KEY,
  item_id BIGINT NOT NULL REFERENCES synthetic_review_items(id),
  reviewer TEXT NOT NULL CHECK (char_length(reviewer) BETWEEN 1 AND 120 AND reviewer = btrim(reviewer) AND reviewer !~ '[[:cntrl:]]'),
  decision TEXT NOT NULL CHECK (decision IN ('approved','rejected')),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 1000 AND reason = btrim(reason) AND reason !~ '[[:cntrl:]]'),
  decided_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (item_id)
);
