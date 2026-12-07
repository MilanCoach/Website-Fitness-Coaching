ALTER TABLE billing_operations ADD COLUMN lease_id TEXT;
ALTER TABLE coaching_cancellations ADD COLUMN no_resumption INTEGER NOT NULL DEFAULT 0;
CREATE TABLE coaching_billing_requests (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, mode TEXT NOT NULL, kind TEXT NOT NULL,
 start_date TEXT, end_date TEXT, note TEXT, created_at INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'received', operation_id TEXT, processed_at INTEGER,
 processed_by TEXT
);
INSERT INTO billing_accounts (client_id,mode,customer_id,subscription_id,schedule_id,contract_id,coaching_start,offer,status,payment_method,created_at,updated_at)
 SELECT s.client_id,c.request_mode,s.stripe_customer,s.stripe_subscription,s.stripe_schedule,s.id,
 json_extract(i.snapshot,'$.startDate'),COALESCE(json_extract(i.snapshot,'$.offer'),json_object('monthlyMinor',COALESCE(json_extract(i.snapshot,'$.monthlyFee'),20000),'promotionalMinor',NULL,'promotionalMonths',NULL,'assessmentMinor',5000,'currency','eur')),
 s.payment_status,'card',s.created_at,s.created_at FROM onboarding_submissions s JOIN onboarding_invites i ON i.id=s.invite_id JOIN onboarding_checkout c ON c.submission_id=s.id
 WHERE s.kind='contract' AND s.current=1 AND s.stripe_customer IS NOT NULL AND c.request_mode IN ('test','live')
 ON CONFLICT(client_id,mode) DO NOTHING;
