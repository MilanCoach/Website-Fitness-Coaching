CREATE TABLE IF NOT EXISTS email_outbox (
  id TEXT PRIMARY KEY,
  payload TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  next_attempt_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_id TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0,
  finished_at INTEGER,
  last_error TEXT
);

CREATE INDEX IF NOT EXISTS email_outbox_due
  ON email_outbox(status, next_attempt_at, lease_until);
