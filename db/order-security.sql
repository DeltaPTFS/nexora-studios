ALTER TABLE nx_projects ADD COLUMN IF NOT EXISTS order_number text NOT NULL DEFAULT ('NX-' || upper(replace(gen_random_uuid()::text,'-','')));
CREATE UNIQUE INDEX IF NOT EXISTS nx_projects_order_number_unique ON nx_projects(order_number);
ALTER TABLE nx_projects ADD COLUMN IF NOT EXISTS order_number_changed_at timestamptz;
ALTER TABLE nx_project_mail ADD COLUMN IF NOT EXISTS payload jsonb;
CREATE TABLE IF NOT EXISTS nx_store_receipts (checkout_id text PRIMARY KEY, owner_id text NOT NULL, email text, test boolean NOT NULL, amount_cents integer NOT NULL, currency text NOT NULL, items jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), order_number text NOT NULL UNIQUE DEFAULT ('NX-' || upper(replace(gen_random_uuid()::text,'-',''))), email_sent_at timestamptz, email_first_attempt_at timestamptz, email_error text, email_payload jsonb);
