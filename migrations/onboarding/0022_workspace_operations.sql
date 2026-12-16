ALTER TABLE coaching_clients ADD COLUMN contact_revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE planner_versions ADD COLUMN publication_note TEXT NOT NULL DEFAULT '';
ALTER TABLE onboarding_replacements ADD COLUMN personal_message TEXT NOT NULL DEFAULT '';
ALTER TABLE planner_reviews ADD COLUMN coach_reply TEXT NOT NULL DEFAULT '';

CREATE TABLE admin_notes (
 subject_id TEXT PRIMARY KEY,
 note TEXT NOT NULL,
 revision INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 updated_by TEXT NOT NULL
);
CREATE TABLE admin_followups (
 id TEXT PRIMARY KEY,
 client_id TEXT REFERENCES coaching_clients(id) ON DELETE CASCADE,
 title TEXT NOT NULL,
 due_at INTEGER NOT NULL,
 completed_at INTEGER,
 revision INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 updated_by TEXT NOT NULL
);
CREATE TABLE admin_task_snoozes (
 task_id TEXT PRIMARY KEY,
 until_at INTEGER NOT NULL,
 revision INTEGER NOT NULL,
 updated_by TEXT NOT NULL
);
CREATE TABLE admin_identity_checks (
 id TEXT PRIMARY KEY,
 client_id TEXT NOT NULL REFERENCES coaching_clients(id) ON DELETE CASCADE,
 method TEXT NOT NULL,
 note TEXT NOT NULL,
 verified_at INTEGER NOT NULL,
 verified_by TEXT NOT NULL
);
CREATE TABLE admin_contact_challenges (
 id TEXT PRIMARY KEY,
 client_id TEXT NOT NULL REFERENCES coaching_clients(id) ON DELETE CASCADE,
 snapshot TEXT NOT NULL,
 code_hash TEXT NOT NULL,
 contact_revision INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 used_at INTEGER,
 created_at INTEGER NOT NULL,
 created_by TEXT NOT NULL
);
CREATE TABLE planner_version_views (
 client_id TEXT NOT NULL REFERENCES coaching_clients(id) ON DELETE CASCADE,
 version_id TEXT NOT NULL REFERENCES planner_versions(id) ON DELETE CASCADE,
 first_opened_at INTEGER NOT NULL,
 PRIMARY KEY(client_id,version_id)
);
CREATE TABLE archive_verification_jobs (
 id TEXT PRIMARY KEY,
 state TEXT NOT NULL CHECK(state IN ('queued','running','passed','failed')),
 requested_at INTEGER NOT NULL,
 requested_by TEXT NOT NULL,
 started_at INTEGER,
 completed_at INTEGER,
 lease_hash TEXT,
 lease_until INTEGER NOT NULL DEFAULT 0,
 result TEXT
);
CREATE UNIQUE INDEX one_active_archive_verification ON archive_verification_jobs((1)) WHERE state IN ('queued','running');
CREATE TABLE checkin_transcripts (
 submission_id TEXT NOT NULL REFERENCES onboarding_submissions(id) ON DELETE CASCADE,
 attachment_id TEXT NOT NULL,
 digest TEXT NOT NULL,
 text TEXT NOT NULL,
 model TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 created_by TEXT NOT NULL,
 PRIMARY KEY(submission_id,attachment_id,digest)
);
CREATE TABLE checkin_transcription_leases (
 job_key TEXT PRIMARY KEY,
 token TEXT NOT NULL,
 expires_at INTEGER NOT NULL
);
