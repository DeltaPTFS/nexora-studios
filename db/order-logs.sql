CREATE TABLE IF NOT EXISTS nx_order_log_outbox (
 project_id uuid PRIMARY KEY REFERENCES nx_projects(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 sent_at timestamptz, attempts integer NOT NULL DEFAULT 0,
 last_error text, lease_until timestamptz
);
CREATE INDEX IF NOT EXISTS nx_order_log_pending ON nx_order_log_outbox(created_at) WHERE sent_at IS NULL;
-- Recover requests that predate delivery tracking. Discord nonce reduces duplicates only briefly.
INSERT INTO nx_order_log_outbox(project_id) SELECT id FROM nx_projects ON CONFLICT DO NOTHING;