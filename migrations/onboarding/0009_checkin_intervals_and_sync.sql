ALTER TABLE coaching_clients ADD COLUMN checkin_interval_days INTEGER NOT NULL DEFAULT 7;
ALTER TABLE coaching_clients ADD COLUMN checkin_next_date TEXT;
ALTER TABLE coaching_clients ADD COLUMN checkin_schedule_id TEXT;
ALTER TABLE coaching_clients ADD COLUMN checkin_last_sent_date TEXT;
ALTER TABLE coaching_clients ADD COLUMN checkin_schedule_lease_until INTEGER NOT NULL DEFAULT 0;
ALTER TABLE coaching_clients ADD COLUMN checkin_schedule_lease_id TEXT;
ALTER TABLE onboarding_invites ADD COLUMN occurrence_key TEXT;
CREATE UNIQUE INDEX onboarding_checkin_occurrence ON onboarding_invites(occurrence_key) WHERE occurrence_key IS NOT NULL;
DROP INDEX onboarding_one_active;
CREATE UNIQUE INDEX onboarding_one_active ON onboarding_invites(client_id,kind) WHERE status='active' AND kind<>'checkin';
CREATE UNIQUE INDEX onboarding_checkin_active_period ON onboarding_invites(client_id,json_extract(snapshot,'$.checkinWeek.start'),json_extract(snapshot,'$.checkinWeek.end')) WHERE status='active' AND kind='checkin';
CREATE TABLE coaching_sync_receipts (
 submission_id TEXT PRIMARY KEY, digest TEXT NOT NULL, files INTEGER NOT NULL,
 bytes INTEGER NOT NULL, completed_at INTEGER NOT NULL
);
