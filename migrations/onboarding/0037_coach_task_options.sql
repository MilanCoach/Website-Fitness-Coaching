-- General tasks keep their existing identity and can now carry private context
-- and the same date-based recurrence options as client reminders.
ALTER TABLE admin_followups ADD COLUMN note TEXT NOT NULL DEFAULT '';
ALTER TABLE admin_followups ADD COLUMN config TEXT;
ALTER TABLE admin_followups ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE admin_followups ADD COLUMN skipped_at INTEGER;
ALTER TABLE admin_followups ADD COLUMN series_id TEXT;
ALTER TABLE admin_followups ADD COLUMN ordinal INTEGER NOT NULL DEFAULT 0;
UPDATE admin_followups SET series_id=id WHERE series_id IS NULL;
CREATE UNIQUE INDEX admin_followup_series_ordinal ON admin_followups(series_id,ordinal);
