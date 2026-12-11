-- Existing published plans, imported logs and archives remain intact.
CREATE TABLE training_items (
 client_id TEXT NOT NULL REFERENCES coaching_clients(id),
 kind TEXT NOT NULL CHECK(kind IN ('session','template','draft','exercise','pin','settings','request')),
 id TEXT NOT NULL, snapshot TEXT NOT NULL, revision INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT '', date TEXT NOT NULL DEFAULT '', deleted INTEGER NOT NULL DEFAULT 0,
 updated_at INTEGER NOT NULL, operation_id TEXT NOT NULL,
 PRIMARY KEY(client_id,kind,id)
);
CREATE UNIQUE INDEX training_one_active ON training_items(client_id)
 WHERE kind='session' AND state='active' AND deleted=0;
CREATE INDEX training_history ON training_items(client_id,kind,date);
CREATE TABLE training_operations (
 client_id TEXT NOT NULL, id TEXT NOT NULL, payload_hash TEXT NOT NULL,
 response TEXT NOT NULL, created_at INTEGER NOT NULL,
 PRIMARY KEY(client_id,id)
);
