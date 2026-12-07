CREATE TABLE coaching_clients (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, created_at INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'onboarding', preferred_channel TEXT NOT NULL DEFAULT 'email',
 whatsapp_phone TEXT, language TEXT NOT NULL DEFAULT 'en',
 checkin_schedule_enabled INTEGER NOT NULL DEFAULT 0, checkin_weekday INTEGER NOT NULL DEFAULT 0,
 checkin_time TEXT NOT NULL DEFAULT '09:00', checkin_last_sent_week TEXT,
 cancelled_at INTEGER, updated_at INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1
);
INSERT INTO coaching_clients (id,name,email,created_at,updated_at)
 SELECT client_id,name,email,MIN(created_at),MAX(created_at) FROM onboarding_invites WHERE kind='contract' GROUP BY client_id;
ALTER TABLE onboarding_invites ADD COLUMN delivery_channel TEXT NOT NULL DEFAULT 'email';
ALTER TABLE onboarding_invites ADD COLUMN share_key TEXT;
ALTER TABLE onboarding_submissions ADD COLUMN payment_method TEXT;
CREATE TABLE coaching_checkins (
 submission_id TEXT PRIMARY KEY, client_id TEXT NOT NULL, week_start TEXT NOT NULL,
 week_end TEXT NOT NULL, average_kg REAL, weights TEXT NOT NULL DEFAULT '[]',
 reviewed_at INTEGER, reviewed_by TEXT, coach_notes TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL
);
CREATE INDEX coaching_checkins_client_week ON coaching_checkins(client_id,week_start,created_at);
CREATE INDEX coaching_checkins_review ON coaching_checkins(reviewed_at,created_at);
CREATE TABLE coaching_dispatches (
 id TEXT PRIMARY KEY, deduplication_key TEXT NOT NULL UNIQUE, client_id TEXT NOT NULL,
 invite_id TEXT, channel TEXT NOT NULL, kind TEXT NOT NULL, recipient TEXT NOT NULL,
 payload TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 sent_at INTEGER, next_attempt_at INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0,
 lease_until INTEGER NOT NULL DEFAULT 0, lease_id TEXT, last_error TEXT
);
CREATE INDEX coaching_dispatches_pending ON coaching_dispatches(sent_at,next_attempt_at);
CREATE TABLE billing_accounts (
 client_id TEXT NOT NULL, mode TEXT NOT NULL, customer_id TEXT, subscription_id TEXT,
 schedule_id TEXT, contract_id TEXT, coaching_start TEXT NOT NULL, offer TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'not_started', payment_method TEXT NOT NULL DEFAULT 'sepa_debit',
 method_summary TEXT, mandate_id TEXT, next_payment_at INTEGER, next_payment_amount INTEGER,
 cancel_at INTEGER, current_period_start INTEGER, current_period_end INTEGER,
 last_reconciled_at INTEGER, last_error TEXT, lease_until INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY(client_id,mode), UNIQUE(customer_id,mode), UNIQUE(subscription_id,mode)
);
CREATE TABLE billing_snapshots (
 kind TEXT NOT NULL, id TEXT NOT NULL, mode TEXT NOT NULL, client_id TEXT,
 status TEXT, amount INTEGER, currency TEXT, created_at INTEGER NOT NULL,
 period_start INTEGER, period_end INTEGER, data TEXT NOT NULL, updated_at INTEGER NOT NULL,
 PRIMARY KEY(kind,id,mode)
);
CREATE INDEX billing_snapshots_client ON billing_snapshots(client_id,kind,created_at);
CREATE INDEX billing_snapshots_created ON billing_snapshots(kind,created_at);
CREATE TABLE billing_operations (
 id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, client_id TEXT, mode TEXT NOT NULL,
 kind TEXT NOT NULL, input TEXT NOT NULL, preview TEXT NOT NULL, fingerprint TEXT NOT NULL,
 approved_by TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT 'preview', confirmed_at INTEGER, completed_at INTEGER,
 result TEXT, error TEXT, lease_until INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX billing_operations_client ON billing_operations(client_id,created_at);
CREATE TABLE billing_pauses (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, mode TEXT NOT NULL, start_date TEXT NOT NULL,
 end_date TEXT NOT NULL, health_exception INTEGER NOT NULL DEFAULT 0, note TEXT,
 state TEXT NOT NULL DEFAULT 'scheduled', operation_id TEXT UNIQUE NOT NULL,
 created_at INTEGER NOT NULL, created_by TEXT NOT NULL, cancelled_at INTEGER
);
CREATE INDEX billing_pauses_client ON billing_pauses(client_id,start_date);
CREATE TABLE billing_adjustments (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, mode TEXT NOT NULL, source_id TEXT NOT NULL,
 kind TEXT NOT NULL, period_start TEXT NOT NULL, period_end TEXT NOT NULL, amount INTEGER NOT NULL,
 description TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'planned', invoice_id TEXT,
 invoice_item_id TEXT, credit_note_id TEXT, refund_id TEXT, created_at INTEGER NOT NULL,
 applied_at INTEGER, error TEXT, UNIQUE(source_id,period_start,mode)
);
CREATE INDEX billing_adjustments_due ON billing_adjustments(client_id,mode,state,period_start);
CREATE TABLE billing_price_changes (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, mode TEXT NOT NULL, effective_date TEXT NOT NULL,
 offer TEXT NOT NULL, consent_reference TEXT NOT NULL, operation_id TEXT NOT NULL UNIQUE,
 state TEXT NOT NULL DEFAULT 'scheduled', created_at INTEGER NOT NULL, applied_at INTEGER
);
CREATE TABLE billing_audit (
 id TEXT PRIMARY KEY, operation_id TEXT, client_id TEXT, mode TEXT NOT NULL, actor TEXT NOT NULL,
 action TEXT NOT NULL, created_at INTEGER NOT NULL, input TEXT, result TEXT, error TEXT
);
CREATE INDEX billing_audit_client ON billing_audit(client_id,created_at);
CREATE TABLE billing_webhooks (
 id TEXT NOT NULL, mode TEXT NOT NULL, event_type TEXT NOT NULL, object_id TEXT,
 received_at INTEGER NOT NULL, processed_at INTEGER, attempts INTEGER NOT NULL DEFAULT 0,
 lease_until INTEGER NOT NULL DEFAULT 0, error TEXT, PRIMARY KEY(id,mode)
);
CREATE TABLE billing_access_links (
 id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, client_id TEXT NOT NULL, mode TEXT NOT NULL,
 scope TEXT NOT NULL DEFAULT 'portal', created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 used_at INTEGER, revoked_at INTEGER
);
CREATE TABLE coaching_cancellations (
 id TEXT PRIMARY KEY, request_hash TEXT UNIQUE NOT NULL, client_id TEXT, name TEXT NOT NULL,
 email TEXT NOT NULL, contract_reference TEXT NOT NULL, type TEXT NOT NULL, reason TEXT,
 requested_date TEXT, received_at INTEGER NOT NULL, calculated_end TEXT, statement TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'received', authenticated INTEGER NOT NULL DEFAULT 0,
 operation_id TEXT, processed_at INTEGER
);
CREATE TABLE coaching_settings (key TEXT PRIMARY KEY,value TEXT NOT NULL,updated_at INTEGER NOT NULL);
