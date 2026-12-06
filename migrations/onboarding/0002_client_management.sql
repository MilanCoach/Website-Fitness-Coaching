ALTER TABLE onboarding_invites ADD COLUMN started_at INTEGER;
ALTER TABLE onboarding_submissions ADD COLUMN current INTEGER NOT NULL DEFAULT 1;
ALTER TABLE onboarding_submissions ADD COLUMN archive_requested_at INTEGER;
ALTER TABLE onboarding_submissions ADD COLUMN archived_at INTEGER;
ALTER TABLE onboarding_submissions ADD COLUMN superseded_at INTEGER;
ALTER TABLE onboarding_submissions ADD COLUMN payment_access_hash TEXT;
ALTER TABLE onboarding_submissions ADD COLUMN payment_access_expires_at INTEGER;
ALTER TABLE onboarding_checkout ADD COLUMN request_id TEXT;
ALTER TABLE onboarding_checkout ADD COLUMN request_payload TEXT;
ALTER TABLE onboarding_checkout ADD COLUMN request_mode TEXT;
ALTER TABLE onboarding_checkout ADD COLUMN request_expires_at INTEGER;
ALTER TABLE onboarding_checkout ADD COLUMN schedule_payload TEXT;
CREATE TABLE onboarding_admin_sessions (
 token_hash TEXT PRIMARY KEY, owner TEXT NOT NULL, created_at INTEGER NOT NULL,
 last_activity_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE onboarding_events (
 id TEXT PRIMARY KEY, event_key TEXT UNIQUE NOT NULL, client_id TEXT NOT NULL,
 subject_id TEXT, kind TEXT NOT NULL, created_at INTEGER NOT NULL,
 actor TEXT, detail TEXT
);
CREATE INDEX onboarding_events_client ON onboarding_events(client_id,created_at);
CREATE TABLE onboarding_downloads (
 id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, submission_id TEXT NOT NULL,
 scope TEXT NOT NULL, email TEXT NOT NULL, phone TEXT,
 created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 used_at INTEGER, revoked_at INTEGER,
 otp_hash TEXT, otp_expires_at INTEGER, otp_attempts INTEGER NOT NULL DEFAULT 0,
 otp_sent_at INTEGER, otp_window_at INTEGER, otp_send_count INTEGER NOT NULL DEFAULT 0,
 otp_lease_until INTEGER NOT NULL DEFAULT 0, verified_at INTEGER
);
CREATE INDEX onboarding_downloads_submission ON onboarding_downloads(submission_id,created_at);
CREATE TABLE onboarding_replacements (
 client_id TEXT PRIMARY KEY, submission_id TEXT NOT NULL, requested_at INTEGER NOT NULL,
 approved_by TEXT NOT NULL, origin TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'archive_pending',
 new_invite_id TEXT, lease_until INTEGER NOT NULL DEFAULT 0
);
ALTER TABLE onboarding_uploads ADD COLUMN scan_state TEXT;
ALTER TABLE onboarding_uploads ADD COLUMN scanner TEXT;
ALTER TABLE onboarding_submissions ADD COLUMN archive_manifest TEXT;
