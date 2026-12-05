CREATE TABLE IF NOT EXISTS onboarding_invites (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, kind TEXT NOT NULL,
 token_hash TEXT UNIQUE NOT NULL, draft_key TEXT,
 email TEXT NOT NULL, name TEXT NOT NULL, snapshot TEXT NOT NULL,
 created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'active', submission_id TEXT,
 request_id TEXT, lease_until INTEGER NOT NULL DEFAULT 0,
 approved_by TEXT NOT NULL, parent_id TEXT
);
CREATE INDEX IF NOT EXISTS onboarding_invites_client ON onboarding_invites(client_id,created_at);
CREATE INDEX IF NOT EXISTS onboarding_invites_expiry ON onboarding_invites(status,expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS onboarding_one_active ON onboarding_invites(client_id,kind) WHERE status='active';
CREATE TABLE IF NOT EXISTS onboarding_submissions (
 id TEXT PRIMARY KEY, invite_id TEXT UNIQUE NOT NULL, client_id TEXT NOT NULL,
 kind TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL,
 created_at INTEGER NOT NULL, manifest_key TEXT NOT NULL,
 receipt_hash TEXT UNIQUE NOT NULL, receipt_expires_at INTEGER NOT NULL,
 request_hash TEXT NOT NULL, result_key TEXT NOT NULL,
 payment_route TEXT, payment_status TEXT NOT NULL DEFAULT 'not_started',
 stripe_customer TEXT, stripe_subscription TEXT, stripe_schedule TEXT, payment_event_at INTEGER NOT NULL DEFAULT 0,
 contract_state TEXT NOT NULL DEFAULT 'complete', final_receipt TEXT
);
CREATE INDEX IF NOT EXISTS onboarding_submissions_client ON onboarding_submissions(client_id,created_at);
CREATE TABLE IF NOT EXISTS onboarding_mail (
 id TEXT PRIMARY KEY, payload TEXT, created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL, sent_at INTEGER, attempts INTEGER NOT NULL DEFAULT 0,
 next_attempt_at INTEGER NOT NULL DEFAULT 0, lease_until INTEGER NOT NULL DEFAULT 0,
 lease_id TEXT
);
CREATE TABLE IF NOT EXISTS onboarding_stripe_events (
 id TEXT PRIMARY KEY, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS onboarding_checkout (
 submission_id TEXT PRIMARY KEY, checkout_id TEXT, checkout_url TEXT,
 expires_at INTEGER, lease_until INTEGER NOT NULL DEFAULT 0, attempt INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS onboarding_uploads (
 invite_id TEXT NOT NULL, attempt_hash TEXT NOT NULL, slot INTEGER NOT NULL,
 object_key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, size INTEGER NOT NULL,
 mime TEXT NOT NULL, checksum TEXT NOT NULL, expires_at INTEGER NOT NULL,
 PRIMARY KEY(invite_id,attempt_hash,slot)
);
