CREATE TABLE billing_reconcile_jobs (
 client_id TEXT NOT NULL, mode TEXT NOT NULL, requested_at INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at INTEGER NOT NULL DEFAULT 0,
 last_error TEXT, PRIMARY KEY(client_id,mode)
);
CREATE INDEX billing_reconcile_due ON billing_reconcile_jobs(mode,next_attempt_at,requested_at);
