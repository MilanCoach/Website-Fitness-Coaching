ALTER TABLE onboarding_downloads ADD COLUMN manual_requested_at INTEGER;
ALTER TABLE onboarding_downloads ADD COLUMN manual_request_window INTEGER;
ALTER TABLE onboarding_downloads ADD COLUMN manual_request_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE onboarding_invites ADD COLUMN manual_sent_at INTEGER;
CREATE TABLE coaching_bank_payments (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, contract_id TEXT NOT NULL,
 period_start TEXT NOT NULL, period_end TEXT NOT NULL, amount INTEGER NOT NULL,
 received_date TEXT NOT NULL, reference TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
 recorded_at INTEGER NOT NULL, recorded_by TEXT NOT NULL, request_hash TEXT UNIQUE NOT NULL,
 reversed_at INTEGER, reversed_by TEXT, reversal_reason TEXT
);
CREATE INDEX coaching_bank_payments_client ON coaching_bank_payments(client_id,period_start,received_date);
CREATE UNIQUE INDEX coaching_bank_payments_reference ON coaching_bank_payments(contract_id,period_start,reference) WHERE reversed_at IS NULL;
CREATE TABLE coaching_bank_period_amounts (
 contract_id TEXT NOT NULL, period_start TEXT NOT NULL, amount INTEGER NOT NULL,
 note TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT NOT NULL,
 PRIMARY KEY(contract_id,period_start)
);
