CREATE TABLE admin_agreement_evidence (
 id TEXT PRIMARY KEY,
 client_id TEXT NOT NULL REFERENCES coaching_clients(id) ON DELETE CASCADE,
 kind TEXT NOT NULL,
 reference TEXT NOT NULL DEFAULT '',
 note TEXT NOT NULL DEFAULT '',
 name TEXT NOT NULL,
 mime TEXT NOT NULL,
 size INTEGER NOT NULL,
 object_key TEXT NOT NULL UNIQUE,
 sha256 TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 created_by TEXT NOT NULL
);
CREATE INDEX admin_evidence_client ON admin_agreement_evidence(client_id,kind,created_at);
