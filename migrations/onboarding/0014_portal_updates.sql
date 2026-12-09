ALTER TABLE coaching_clients ADD COLUMN lifecycle_override TEXT;
ALTER TABLE coaching_clients ADD COLUMN portal_access_until INTEGER;
ALTER TABLE coaching_clients ADD COLUMN departure_notice_at INTEGER;

CREATE TRIGGER coaching_departure_window AFTER UPDATE OF status ON coaching_clients
WHEN NEW.status='left' AND OLD.status<>'left'
BEGIN
 UPDATE coaching_clients SET portal_access_until=NEW.updated_at+604800000,
 departure_notice_at=NULL,checkin_schedule_enabled=0 WHERE id=NEW.id;
 UPDATE onboarding_invites SET status='revoked',draft_key=NULL
 WHERE client_id=NEW.id AND status='active';
 DELETE FROM planner_checkin_access WHERE client_id=NEW.id;
END;
CREATE TRIGGER coaching_restore_access AFTER UPDATE OF status ON coaching_clients
WHEN NEW.status<>'left' AND OLD.status='left'
BEGIN
 UPDATE coaching_clients SET portal_access_until=NULL,departure_notice_at=NULL WHERE id=NEW.id;
END;

CREATE TABLE planner_portal_state (
 client_id TEXT PRIMARY KEY REFERENCES coaching_clients(id),first_seen_at INTEGER NOT NULL,
 seen_nutrition TEXT,seen_training TEXT,seen_checkin_at INTEGER NOT NULL DEFAULT 0
);
ALTER TABLE planner_enrolments ADD COLUMN verification_hash TEXT;
ALTER TABLE planner_enrolments ADD COLUMN verification_attempts INTEGER NOT NULL DEFAULT 0;
UPDATE planner_enrolments SET revoked_at=created_at WHERE used_at IS NULL AND revoked_at IS NULL;

CREATE TABLE coaching_cancellation_verifications (
 request_id TEXT PRIMARY KEY REFERENCES coaching_cancellations(id),token_hash TEXT NOT NULL UNIQUE,
 expires_at INTEGER NOT NULL,verified_at INTEGER,lease_until INTEGER NOT NULL DEFAULT 0
);
