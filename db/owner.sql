-- Run after staff.sql, projects.sql and discord-links.sql.
BEGIN;
CREATE TABLE IF NOT EXISTS nx_accounts (
 id text PRIMARY KEY CHECK(id ~ '^([0-9]{15,22}|google_[a-zA-Z0-9_-]{1,100})$'),
 provider text NOT NULL CHECK(provider IN ('google','discord')), name text NOT NULL,
 first_seen timestamptz NOT NULL DEFAULT now(), last_seen timestamptz NOT NULL DEFAULT now(),
 banned_at timestamptz, banned_by text, ban_reason text, revoked_before timestamptz
);
CREATE TABLE IF NOT EXISTS nx_owner_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor text NOT NULL, target text NOT NULL,
 action text NOT NULL, reason text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS nx_loa (
 id uuid PRIMARY KEY, staff_id text NOT NULL REFERENCES nx_accounts(id), starts date NOT NULL, ends date NOT NULL,
 reason text NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','denied','cancelled')),
 reviewer text, decision_note text, created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz,
 CHECK(ends>=starts)
);
CREATE INDEX IF NOT EXISTS nx_loa_staff ON nx_loa(staff_id,created_at DESC);
CREATE INDEX IF NOT EXISTS nx_accounts_seen ON nx_accounts(last_seen DESC);
INSERT INTO nx_accounts(id,provider,name) SELECT DISTINCT owner_id,CASE WHEN owner_id LIKE 'google_%' THEN 'google' ELSE 'discord' END,'Existing project account' FROM nx_projects WHERE owner_id ~ '^([0-9]{15,22}|google_[a-zA-Z0-9_-]{1,100})$' ON CONFLICT DO NOTHING;
INSERT INTO nx_accounts(id,provider,name) SELECT google_id,'google','Existing linked account' FROM nx_discord_links ON CONFLICT DO NOTHING;
INSERT INTO nx_accounts(id,provider,name) SELECT discord_id,'discord','Existing linked account' FROM nx_discord_links ON CONFLICT DO NOTHING;
INSERT INTO nx_accounts(id,provider,name) SELECT DISTINCT assignee,'discord','Existing staff account' FROM nx_staff_orders WHERE assignee ~ '^[0-9]{15,22}$' ON CONFLICT DO NOTHING;
INSERT INTO nx_accounts(id,provider,name) SELECT DISTINCT staff_id,'discord','Existing staff account' FROM nx_staff_payouts WHERE staff_id ~ '^[0-9]{15,22}$' ON CONFLICT DO NOTHING;
COMMIT;