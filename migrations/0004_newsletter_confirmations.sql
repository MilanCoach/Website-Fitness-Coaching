CREATE TABLE IF NOT EXISTS newsletter_confirmations (
  token_hash TEXT PRIMARY KEY,
  request_hash TEXT NOT NULL,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  sent_at INTEGER,
  confirmed_at INTEGER,
  contact_id TEXT
);
CREATE INDEX IF NOT EXISTS newsletter_confirmations_request ON newsletter_confirmations(request_hash, expires_at);
CREATE INDEX IF NOT EXISTS newsletter_confirmations_expiry ON newsletter_confirmations(expires_at);
