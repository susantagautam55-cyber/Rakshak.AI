BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'synthetic_review_items_source_topic_limit' AND conrelid = 'synthetic_review_items'::regclass) THEN
    ALTER TABLE synthetic_review_items ADD CONSTRAINT synthetic_review_items_source_topic_limit
      CHECK (char_length(source_topic) BETWEEN 1 AND 249 AND source_topic ~ '^[A-Za-z0-9._-]+$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'synthetic_review_items_source_offset_limit' AND conrelid = 'synthetic_review_items'::regclass) THEN
    ALTER TABLE synthetic_review_items ADD CONSTRAINT synthetic_review_items_source_offset_limit
      CHECK (source_offset ~ '^(0|[1-9][0-9]{0,18})$' AND source_offset::numeric <= 9223372036854775807);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'synthetic_review_items_payload_limit' AND conrelid = 'synthetic_review_items'::regclass) THEN
    ALTER TABLE synthetic_review_items ADD CONSTRAINT synthetic_review_items_payload_limit
      CHECK (octet_length(payload) BETWEEN 1 AND 262144);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'synthetic_review_items_classification_limit' AND conrelid = 'synthetic_review_items'::regclass) THEN
    ALTER TABLE synthetic_review_items ADD CONSTRAINT synthetic_review_items_classification_limit
      CHECK (char_length(classification) BETWEEN 1 AND 64 AND classification ~ '^[A-Za-z0-9._-]+$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'synthetic_review_decisions_reviewer_limit' AND conrelid = 'synthetic_review_decisions'::regclass) THEN
    ALTER TABLE synthetic_review_decisions ADD CONSTRAINT synthetic_review_decisions_reviewer_limit
      CHECK (char_length(reviewer) BETWEEN 1 AND 120 AND reviewer = btrim(reviewer) AND reviewer !~ '[[:cntrl:]]' AND octet_length(reviewer) <= 120);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'synthetic_review_decisions_reason_limit' AND conrelid = 'synthetic_review_decisions'::regclass) THEN
    ALTER TABLE synthetic_review_decisions ADD CONSTRAINT synthetic_review_decisions_reason_limit
      CHECK (char_length(reason) BETWEEN 1 AND 1000 AND reason = btrim(reason) AND reason !~ '[[:cntrl:]]' AND octet_length(reason) <= 1000);
  END IF;
END
$$;

COMMIT;
