ALTER TABLE nx_project_mail ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;
ALTER TABLE nx_project_mail ADD COLUMN IF NOT EXISTS first_attempt_at timestamptz;
ALTER TABLE nx_project_mail ADD COLUMN IF NOT EXISTS last_error text;
ALTER TABLE nx_project_mail ADD COLUMN IF NOT EXISTS lease_until timestamptz;
UPDATE nx_project_mail SET first_attempt_at=created_at WHERE first_attempt_at IS NULL AND sent_at IS NOT NULL;
INSERT INTO nx_project_mail(project_id,event) SELECT id,'requested' FROM nx_projects WHERE test OR email IS NOT NULL ON CONFLICT DO NOTHING;
