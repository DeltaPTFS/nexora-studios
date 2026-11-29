ALTER TABLE nx_projects ADD COLUMN IF NOT EXISTS customer_name text;
UPDATE nx_projects p SET customer_name=a.name FROM nx_accounts a WHERE p.owner_id=a.id AND a.provider='google' AND p.email IS NOT NULL AND p.customer_name IS NULL AND a.name IS NOT NULL;
ALTER TABLE nx_billing_contacts ADD COLUMN IF NOT EXISTS customer_name text;
UPDATE nx_billing_contacts b SET customer_name=a.name FROM nx_accounts a WHERE b.owner_id=a.id AND a.provider='google' AND b.customer_name IS NULL AND a.name IS NOT NULL;
