BEGIN;
CREATE TABLE IF NOT EXISTS nx_projects (
 id uuid PRIMARY KEY, owner_id text NOT NULL, email text, project_name text NOT NULL, requirements text NOT NULL,
 config jsonb NOT NULL, quote jsonb NOT NULL, department text NOT NULL,
 status text NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','approved','declined','checkout_pending','paid','in_progress','ready')),
 test boolean NOT NULL DEFAULT true, checkout_id text UNIQUE, checkout_url text, checkout_started timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), reviewer text
);
CREATE INDEX IF NOT EXISTS nx_projects_owner ON nx_projects(owner_id,created_at DESC);
ALTER TABLE nx_staff_orders ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES nx_projects(id);
CREATE TABLE IF NOT EXISTS nx_project_mail (
 project_id uuid NOT NULL REFERENCES nx_projects(id), event text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 sent_at timestamptz, provider_id text, PRIMARY KEY(project_id,event)
);
COMMIT;