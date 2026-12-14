CREATE TABLE nutrition_shopping_lists (
 client_id TEXT PRIMARY KEY REFERENCES coaching_clients(id) ON DELETE CASCADE,
 snapshot TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1,
 updated_at INTEGER NOT NULL,
 offline_operation TEXT
);

ALTER TABLE planner_reviews ADD COLUMN template_scope TEXT NOT NULL DEFAULT '{}';
