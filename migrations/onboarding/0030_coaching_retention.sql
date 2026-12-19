CREATE TABLE coaching_retention (
 client_id TEXT PRIMARY KEY REFERENCES coaching_clients(id), ended_at INTEGER NOT NULL,
 media_completed_at INTEGER,health_completed_at INTEGER,manual_media_at INTEGER,manual_health_at INTEGER,
 hold_until INTEGER,hold_reason TEXT
);
CREATE TABLE coaching_retention_local_jobs (
 id TEXT PRIMARY KEY,client_id TEXT NOT NULL REFERENCES coaching_clients(id),
 scope TEXT NOT NULL CHECK(scope IN ('media','health')),created_at INTEGER NOT NULL,cutoff_at INTEGER NOT NULL,
 completed_at INTEGER,result TEXT,UNIQUE(client_id,scope,created_at)
);
CREATE TRIGGER retention_returned_client AFTER UPDATE OF status ON coaching_clients
WHEN OLD.status='left' AND NEW.status<>'left'
BEGIN
 DELETE FROM coaching_retention_local_jobs WHERE client_id=NEW.id AND completed_at IS NULL;
 DELETE FROM coaching_retention WHERE client_id=NEW.id;
END;
