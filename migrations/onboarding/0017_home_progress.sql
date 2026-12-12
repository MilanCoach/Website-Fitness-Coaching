CREATE TABLE training_items_home (
 client_id TEXT NOT NULL REFERENCES coaching_clients(id),
 kind TEXT NOT NULL CHECK(kind IN ('session','template','draft','exercise','pin','settings','request','weight','cardio')),
 id TEXT NOT NULL, snapshot TEXT NOT NULL, revision INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT '', date TEXT NOT NULL DEFAULT '', deleted INTEGER NOT NULL DEFAULT 0,
 updated_at INTEGER NOT NULL, operation_id TEXT NOT NULL,
 PRIMARY KEY(client_id,kind,id)
);
INSERT INTO training_items_home SELECT * FROM training_items;
DROP TABLE training_items;
ALTER TABLE training_items_home RENAME TO training_items;
CREATE UNIQUE INDEX training_one_active ON training_items(client_id)
 WHERE kind='session' AND state='active' AND deleted=0;
CREATE INDEX training_history ON training_items(client_id,kind,date);
