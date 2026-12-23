CREATE TABLE IF NOT EXISTS nx_refund_requests (
 id uuid PRIMARY KEY, owner_id text NOT NULL, kind text NOT NULL CHECK(kind IN ('project','store')), order_id text NOT NULL, checkout_id text NOT NULL, test boolean NOT NULL,
 order_name text NOT NULL, original_cents integer NOT NULL CHECK(original_cents>0), requested_cents integer NOT NULL CHECK(requested_cents>0 AND requested_cents<=original_cents), reason text NOT NULL CHECK(length(reason) BETWEEN 20 AND 2000),
 status text NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','approved','declined','refunded','cancelled')), approved_cents integer CHECK(approved_cents>0 AND approved_cents<=requested_cents), decision_note text, reviewer text, stripe_refund_id text UNIQUE, refunded_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS nx_refund_one_active ON nx_refund_requests(checkout_id,test) WHERE status IN ('requested','approved','refunded');
CREATE INDEX IF NOT EXISTS nx_refund_customer ON nx_refund_requests(owner_id,test,created_at DESC);
CREATE TABLE IF NOT EXISTS nx_support_tickets (
 id uuid PRIMARY KEY, discord_id text NOT NULL, category text NOT NULL CHECK(category IN ('general','technical','billing','orders','partnerships','careers')), status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','claimed','closed')), assignee text, opened_message_id text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS nx_support_one_open ON nx_support_tickets(discord_id) WHERE status IN ('open','claimed');
CREATE INDEX IF NOT EXISTS nx_support_queue ON nx_support_tickets(status,updated_at DESC);
CREATE TABLE IF NOT EXISTS nx_support_messages (
 id text PRIMARY KEY, ticket_id uuid NOT NULL REFERENCES nx_support_tickets(id), actor text NOT NULL, direction text NOT NULL CHECK(direction IN ('customer','staff')), body text NOT NULL CHECK(length(body) BETWEEN 1 AND 1500), created_at timestamptz NOT NULL DEFAULT now(), delivered_at timestamptz
);
CREATE INDEX IF NOT EXISTS nx_support_messages_ticket ON nx_support_messages(ticket_id,created_at);
