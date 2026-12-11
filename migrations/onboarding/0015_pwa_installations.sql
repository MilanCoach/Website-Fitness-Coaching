ALTER TABLE planner_sessions ADD COLUMN credential_id TEXT;
ALTER TABLE planner_sessions ADD COLUMN installation_id TEXT;
ALTER TABLE planner_passkeys ADD COLUMN rp_id TEXT;
ALTER TABLE planner_templates ADD COLUMN offline_operation TEXT;
ALTER TABLE planner_diaries ADD COLUMN offline_operation TEXT;
CREATE TABLE pwa_installations (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES coaching_clients(id),
 credential_id TEXT NOT NULL REFERENCES planner_passkeys(id), public_key TEXT NOT NULL,
 label TEXT NOT NULL, created_at INTEGER NOT NULL, last_online_at INTEGER NOT NULL,
 authorization_expires_at INTEGER NOT NULL, offline_tested_at INTEGER,
 revoked_at INTEGER, revoked_by TEXT, test_challenge TEXT NOT NULL,
 UNIQUE(client_id,id)
);
CREATE INDEX pwa_installations_client ON pwa_installations(client_id,created_at);
CREATE TABLE pwa_sync_operations (
 client_id TEXT NOT NULL, operation_id TEXT NOT NULL, installation_id TEXT NOT NULL,
 action TEXT NOT NULL, payload_hash TEXT NOT NULL, status TEXT NOT NULL,
 response TEXT, created_at INTEGER NOT NULL,
 PRIMARY KEY(client_id,operation_id)
);
