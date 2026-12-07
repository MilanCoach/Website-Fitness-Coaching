CREATE TABLE coaching_submission_proofs (
 id TEXT PRIMARY KEY, proof_hash TEXT UNIQUE NOT NULL, invite_id TEXT NOT NULL,
 attempt_hash TEXT NOT NULL, action TEXT NOT NULL, created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL, used_at INTEGER
);
CREATE INDEX coaching_submission_proofs_invite ON coaching_submission_proofs(invite_id,expires_at);
ALTER TABLE onboarding_uploads ADD COLUMN original_name TEXT;
ALTER TABLE onboarding_uploads ADD COLUMN sanitized INTEGER NOT NULL DEFAULT 0;
ALTER TABLE onboarding_uploads ADD COLUMN sanitizer_version TEXT;
ALTER TABLE onboarding_uploads ADD COLUMN width INTEGER;
ALTER TABLE onboarding_uploads ADD COLUMN height INTEGER;
ALTER TABLE onboarding_uploads ADD COLUMN source_size INTEGER;
CREATE TABLE coaching_upload_locks (invite_id TEXT PRIMARY KEY,request_id TEXT NOT NULL,lease_until INTEGER NOT NULL);
CREATE TABLE coaching_staging_objects (object_key TEXT PRIMARY KEY,invite_id TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL);
