ALTER TABLE onboarding_submissions ADD COLUMN offer_expires_at INTEGER;
ALTER TABLE onboarding_submissions ADD COLUMN provider_approved_at INTEGER;
ALTER TABLE onboarding_submissions ADD COLUMN provider_approved_by TEXT;
ALTER TABLE onboarding_submissions ADD COLUMN acceptance_sent_at INTEGER;
ALTER TABLE onboarding_submissions ADD COLUMN offer_withdrawn_at INTEGER;
CREATE INDEX IF NOT EXISTS onboarding_pending_offers ON onboarding_submissions(contract_state,offer_expires_at);
