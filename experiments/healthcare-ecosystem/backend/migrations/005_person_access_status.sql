ALTER TABLE platform.person
  ADD COLUMN access_status text NOT NULL DEFAULT 'active'
  CHECK (access_status IN ('active', 'suspended'));

ALTER TABLE platform.identity_link
  ADD COLUMN status text NOT NULL DEFAULT 'active'
  CHECK (status IN ('active', 'revoked'));
