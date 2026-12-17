ALTER TABLE coaching_clients ADD COLUMN deleted_at INTEGER;
CREATE TABLE client_deletion_requests (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, owner TEXT NOT NULL,
 fingerprint TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 completed_at INTEGER, email_hash TEXT NOT NULL, file_keys TEXT NOT NULL DEFAULT '[]', files_deleted_at INTEGER
);
CREATE INDEX client_deletion_requests_pending ON client_deletion_requests(client_id,completed_at);
