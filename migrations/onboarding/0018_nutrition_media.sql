CREATE TABLE nutrition_attachments (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES coaching_clients(id),
 kind TEXT NOT NULL CHECK(kind IN ('voice','file')), name TEXT NOT NULL,
 original_name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL,
 sha256 TEXT NOT NULL, object_key TEXT NOT NULL, state TEXT NOT NULL,
 created_at INTEGER NOT NULL, expires_at INTEGER, request_id TEXT,
 duration REAL, metadata TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX nutrition_attachment_owner ON nutrition_attachments(client_id,created_at);
CREATE INDEX nutrition_attachment_expiry ON nutrition_attachments(state,expires_at);
ALTER TABLE planner_reviews ADD COLUMN multimedia TEXT NOT NULL DEFAULT '{"voices":[],"files":[]}';
