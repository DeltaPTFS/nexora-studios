BEGIN;
CREATE TABLE IF NOT EXISTS nx_billing_contacts (
 owner_id text NOT NULL, test boolean NOT NULL, email text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(owner_id,test)
);
CREATE TABLE IF NOT EXISTS nx_renewals (
 invoice_id text PRIMARY KEY, subscription_id text NOT NULL, owner_id text NOT NULL, test boolean NOT NULL, amount_cents integer NOT NULL,
 first_failed timestamptz NOT NULL, deadline timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'grace' CHECK(state IN ('grace','overdue','resolved')),
 email_sent_at timestamptz, dm_sent_at timestamptz, escalated_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nx_renewal_queue ON nx_renewals(state,deadline);
COMMIT;