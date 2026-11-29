-- Apply to a dedicated Nexora PostgreSQL database before enabling staff operations.
BEGIN;
CREATE TABLE IF NOT EXISTS nx_staff_orders (
 id text PRIMARY KEY, checkout_id text NOT NULL, item_id text NOT NULL,
 service text NOT NULL, category text NOT NULL CHECK (category IN ('bot','web','app','design','hosting','maintenance')),
 quantity integer NOT NULL CHECK(quantity>0), paid_cents integer NOT NULL CHECK(paid_cents>=0),
 commission_cents integer NOT NULL CHECK(commission_cents>=0 AND commission_cents<=paid_cents),
 test boolean NOT NULL, assignee text, status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','claimed','submitted','approved','held')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 reviewer text, CHECK (status NOT IN ('claimed','submitted','approved') OR assignee IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS nx_staff_orders_queue ON nx_staff_orders(test,status,category);
CREATE INDEX IF NOT EXISTS nx_staff_orders_assignee ON nx_staff_orders(test,assignee);
CREATE TABLE IF NOT EXISTS nx_staff_payouts (
 id text PRIMARY KEY, staff_id text NOT NULL, amount_cents integer NOT NULL CHECK(amount_cents>0), test boolean NOT NULL,
 status text NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','approved','rejected','paid')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 reviewer text, payment_reference text
);
CREATE UNIQUE INDEX IF NOT EXISTS nx_one_active_payout ON nx_staff_payouts(staff_id,test) WHERE status IN ('requested','approved');
COMMIT;
