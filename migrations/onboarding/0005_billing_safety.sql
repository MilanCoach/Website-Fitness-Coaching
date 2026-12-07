ALTER TABLE billing_adjustments ADD COLUMN request_payload TEXT;
ALTER TABLE billing_accounts ADD COLUMN lease_id TEXT;
CREATE INDEX coaching_clients_email ON coaching_clients(email);
