ALTER TABLE admin_reminder_templates ADD COLUMN standard INTEGER CHECK(standard IS NULL OR standard IN (0,1));
CREATE TABLE admin_reminder_client_defaults (
 client_id TEXT PRIMARY KEY REFERENCES coaching_clients(id) ON DELETE CASCADE,
 configured_at INTEGER NOT NULL,
 setup_token TEXT NOT NULL
);
