BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'synthetic_review_items_kafka_topic_name'
      AND conrelid = 'synthetic_review_items'::regclass
  ) THEN
    ALTER TABLE synthetic_review_items
      ADD CONSTRAINT synthetic_review_items_kafka_topic_name
      CHECK (source_topic NOT IN ('.', '..'));
  END IF;
END
$$;

COMMIT;
