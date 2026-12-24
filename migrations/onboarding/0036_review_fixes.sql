-- A declined application remains separate from an ordinary archive.
ALTER TABLE coaching_applicants ADD COLUMN decision TEXT CHECK(decision IS NULL OR decision='declined');

-- Minimal recurrence checkpoints survive removal of completed reminder history.
CREATE TABLE admin_reminder_progress (
 rule_id TEXT PRIMARY KEY REFERENCES admin_reminder_rules(id) ON DELETE CASCADE,
 completed_count INTEGER NOT NULL,
 last_ordinal INTEGER NOT NULL,
 last_due_at INTEGER NOT NULL,
 last_completed_at INTEGER,
 last_source_at INTEGER NOT NULL DEFAULT 0
);
