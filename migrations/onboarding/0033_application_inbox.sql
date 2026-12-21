ALTER TABLE coaching_applicants ADD COLUMN submission_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE coaching_applicants ADD COLUMN time_zone TEXT NOT NULL DEFAULT '';
ALTER TABLE coaching_applicants ADD COLUMN review_status TEXT NOT NULL DEFAULT 'new' CHECK(review_status IN ('new','contacted','archived'));
ALTER TABLE coaching_applicants ADD COLUMN archived_from TEXT NOT NULL DEFAULT 'new' CHECK(archived_from IN ('new','contacted'));
ALTER TABLE coaching_applicants ADD COLUMN application_note TEXT;
ALTER TABLE coaching_applicants ADD COLUMN deleted_at INTEGER;
CREATE INDEX coaching_applicants_inbox ON coaching_applicants(deleted_at,review_status,created_at);
