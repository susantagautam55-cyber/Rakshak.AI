CREATE SCHEMA content;

CREATE TABLE content.public_post (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('news', 'notice')),
  title text NOT NULL,
  body text NOT NULL,
  state text NOT NULL CHECK (state IN ('draft', 'published', 'archived')),
  published_at timestamptz,
  ends_at timestamptz,
  CHECK (state <> 'published' OR published_at IS NOT NULL),
  CHECK (ends_at IS NULL OR (published_at IS NOT NULL AND ends_at > published_at))
);

CREATE INDEX public_post_listing ON content.public_post(kind, published_at DESC)
  WHERE state = 'published';
