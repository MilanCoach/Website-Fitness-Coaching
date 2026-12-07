ALTER TABLE coaching_cancellations ADD COLUMN contract_id TEXT;
ALTER TABLE coaching_cancellations ADD COLUMN approval TEXT;
ALTER TABLE coaching_cancellations ADD COLUMN approval_hash TEXT;
ALTER TABLE coaching_cancellations ADD COLUMN approval_expires_at INTEGER;
ALTER TABLE coaching_cancellations ADD COLUMN approval_owner TEXT;
