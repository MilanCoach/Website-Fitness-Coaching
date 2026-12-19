CREATE TABLE coaching_cancellation_followups (
 id TEXT PRIMARY KEY,
 client_id TEXT,
 request_id TEXT,
 email TEXT NOT NULL,
 recipient_name TEXT NOT NULL DEFAULT '',
 confirmed_end_date TEXT,
 personal_note TEXT NOT NULL DEFAULT '',
 reason_known INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','queued','sent')),
 approved_by TEXT,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 sent_at INTEGER,
 feedback_hash TEXT UNIQUE,
 feedback_expires_at INTEGER,
 feedback_rating INTEGER CHECK(feedback_rating IS NULL OR feedback_rating BETWEEN 1 AND 5),
 feedback_message TEXT,
 leaving_reason TEXT,
 feedback_received_at INTEGER
);
CREATE INDEX cancellation_followups_work ON coaching_cancellation_followups(state,created_at);
-- Preserve persisted records and receipts. Delivery policy discards obsolete queued messages.
