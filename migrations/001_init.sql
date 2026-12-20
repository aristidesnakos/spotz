-- Spotz v1 schema. Applied by `npm run migrate` (scripts/migrate.ts).

CREATE TABLE IF NOT EXISTS places (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  google_place_id   text NOT NULL UNIQUE,
  name              text NOT NULL,
  chain_name        text,
  neighborhood      text,
  neighborhood_missing boolean NOT NULL DEFAULT false,
  city              text,
  country           text,
  lat               double precision,
  lng               double precision,
  address           text,
  cuisine           text NOT NULL DEFAULT 'Other',
  cuisine_secondary text,
  kind              text NOT NULL DEFAULT 'restaurant'
                    CHECK (kind IN ('restaurant', 'cafe', 'bar', 'bakery')),
  status            text NOT NULL DEFAULT 'want_to_try'
                    CHECK (status IN ('want_to_try', 'been_there')),
  visited_at        timestamptz,
  first_seen_at     timestamptz NOT NULL,
  notes             text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS places_city_idx ON places (city, neighborhood);
CREATE INDEX IF NOT EXISTS places_chain_idx ON places (chain_name) WHERE chain_name IS NOT NULL;

-- One row per place found in a screenshot. Rows from one screenshot share upload_id.
CREATE TABLE IF NOT EXISTS captures (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  upload_id           uuid NOT NULL,
  place_index         integer NOT NULL DEFAULT 0,
  place_id            uuid REFERENCES places (id) ON DELETE SET NULL,
  screenshot_url      text NOT NULL,
  screenshot_taken_at timestamptz NOT NULL,
  date_source         text NOT NULL CHECK (date_source IN ('photos', 'metadata', 'upload')),
  source_app          text,
  raw_extraction      jsonb,
  candidates          jsonb NOT NULL DEFAULT '[]'::jsonb,
  match_confidence    double precision,
  decision            text,
  state               text NOT NULL DEFAULT 'pending'
                      CHECK (state IN ('pending', 'saved', 'rejected')),
  reject_reason       text,
  -- true when saving this capture inserted the place (Undo then deletes it)
  created_place       boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS captures_place_idx ON captures (place_id);
CREATE INDEX IF NOT EXISTS captures_state_idx ON captures (state, created_at DESC);
CREATE INDEX IF NOT EXISTS captures_upload_idx ON captures (upload_id);
