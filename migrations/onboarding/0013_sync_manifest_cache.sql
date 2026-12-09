ALTER TABLE onboarding_submissions ADD COLUMN sync_revision INTEGER NOT NULL DEFAULT 1;
CREATE TRIGGER onboarding_sync_state_changed AFTER UPDATE OF manifest_key,current,archive_requested_at,archived_at,contract_state ON onboarding_submissions
 WHEN OLD.manifest_key IS NOT NEW.manifest_key OR OLD.current IS NOT NEW.current
  OR OLD.archive_requested_at IS NOT NEW.archive_requested_at OR OLD.archived_at IS NOT NEW.archived_at
  OR OLD.contract_state IS NOT NEW.contract_state
 BEGIN UPDATE onboarding_submissions SET sync_revision=sync_revision+1 WHERE id=NEW.id; END;
INSERT INTO coaching_settings(key,value,updated_at) VALUES('mac-sync-archive-id',lower(hex(randomblob(16))),0);
