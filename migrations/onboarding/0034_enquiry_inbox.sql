CREATE TABLE coaching_enquiries (
 id TEXT PRIMARY KEY,
 request_hash TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL,
 email TEXT NOT NULL,
 salutation TEXT NOT NULL DEFAULT '',
 message TEXT NOT NULL,
 note TEXT NOT NULL DEFAULT '',
 review_status TEXT NOT NULL DEFAULT 'new' CHECK(review_status IN ('new','replied','archived')),
 archived_from TEXT NOT NULL DEFAULT 'new' CHECK(archived_from IN ('new','replied')),
 reviewed_by TEXT,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 deleted_at INTEGER
);
CREATE INDEX coaching_enquiries_inbox ON coaching_enquiries(deleted_at,review_status,created_at);

-- Previously linked applications remain available in the Inbox archive.
UPDATE coaching_applicants SET
 archived_from=CASE WHEN review_status<>'archived' THEN review_status ELSE archived_from END,
 review_status='archived'
WHERE status='invited' AND deleted_at IS NULL;
