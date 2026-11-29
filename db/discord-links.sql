BEGIN;
CREATE TABLE IF NOT EXISTS nx_discord_links (
 google_id text PRIMARY KEY CHECK(google_id ~ '^google_[a-zA-Z0-9_-]{1,100}$'),
 discord_id text NOT NULL UNIQUE CHECK(discord_id ~ '^[0-9]{15,22}$'),
 linked_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;