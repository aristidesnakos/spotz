-- Read-only share links. A share stores a filter, not a copy of the places,
-- so the shared list stays current until the link is revoked.
CREATE TABLE IF NOT EXISTS shares (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token         text NOT NULL UNIQUE,
  title         text NOT NULL,
  filters       jsonb NOT NULL DEFAULT '{}'::jsonb,
  include_notes boolean NOT NULL DEFAULT true,
  include_status boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  revoked_at    timestamptz
);
