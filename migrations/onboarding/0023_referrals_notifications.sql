-- Promotional credit is independent of cash/customer balance. Existing signed
-- contracts, snapshots, receipts and diary identities are intentionally unchanged.
ALTER TABLE planner_templates ADD COLUMN archived_at INTEGER;
ALTER TABLE planner_foods ADD COLUMN archived_at INTEGER;
CREATE TABLE referral_people (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES coaching_clients(id),
 created_at INTEGER NOT NULL, departed_at INTEGER, last_status TEXT
);
CREATE TABLE referral_person_clients (
 client_id TEXT PRIMARY KEY REFERENCES coaching_clients(id), person_id TEXT NOT NULL REFERENCES referral_people(id)
);
CREATE INDEX referral_person_clients_person ON referral_person_clients(person_id);
CREATE TABLE referral_identity_aliases (
 digest TEXT PRIMARY KEY, person_id TEXT NOT NULL REFERENCES referral_people(id), created_at INTEGER NOT NULL
);
CREATE TABLE referral_codes (
 person_id TEXT PRIMARY KEY REFERENCES referral_people(id), code TEXT NOT NULL UNIQUE,
 created_at INTEGER NOT NULL
);
CREATE TABLE referral_pending (
 client_id TEXT PRIMARY KEY, code TEXT NOT NULL, captured_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL, explicit INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE referral_claims (
 id TEXT PRIMARY KEY, newcomer_person TEXT NOT NULL UNIQUE REFERENCES referral_people(id),
 newcomer_client TEXT NOT NULL REFERENCES coaching_clients(id),
 referrer_person TEXT NOT NULL REFERENCES referral_people(id), referrer_client TEXT NOT NULL REFERENCES coaching_clients(id),
 submitted_at INTEGER NOT NULL, signed_at INTEGER NOT NULL, confirmed_at INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT 'confirmed', terms_version TEXT NOT NULL,
 source TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', actor TEXT NOT NULL,
 CHECK(newcomer_person<>referrer_person)
);
CREATE INDEX referral_claims_referrer ON referral_claims(referrer_person,submitted_at);
CREATE TABLE referral_attempts (
 request_key TEXT PRIMARY KEY, client_id TEXT NOT NULL, input_hash TEXT NOT NULL,
 created_at INTEGER NOT NULL, error TEXT, claim_id TEXT
);
CREATE INDEX referral_attempts_client ON referral_attempts(client_id,created_at);
CREATE TABLE referral_awards (
 id TEXT PRIMARY KEY, person_id TEXT NOT NULL REFERENCES referral_people(id),
 client_id TEXT NOT NULL REFERENCES coaching_clients(id), pair_key TEXT,
 amount INTEGER NOT NULL CHECK(amount>0), state TEXT NOT NULL CHECK(state IN ('pending','provisional','valid','invalid','expired')),
 earned_at INTEGER NOT NULL, expires_at INTEGER, reason TEXT NOT NULL, actor TEXT NOT NULL,
 UNIQUE(pair_key,person_id)
);
CREATE TABLE referral_award_claims (
 award_id TEXT NOT NULL REFERENCES referral_awards(id), claim_id TEXT NOT NULL REFERENCES referral_claims(id),
 PRIMARY KEY(award_id,claim_id)
);
CREATE TABLE referral_setups (
 person_id TEXT PRIMARY KEY REFERENCES referral_people(id), contract_id TEXT NOT NULL,
 setup_id TEXT NOT NULL, authorised_at INTEGER NOT NULL
);
CREATE TABLE referral_first_payments (
 person_id TEXT PRIMARY KEY REFERENCES referral_people(id), client_id TEXT NOT NULL,
 contract_id TEXT NOT NULL, invoice_id TEXT NOT NULL, charge_ids TEXT NOT NULL DEFAULT '[]',
 settled_at INTEGER, cash_paid INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE referral_refunds (
 id TEXT PRIMARY KEY, person_id TEXT NOT NULL, invoice_id TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount>0), succeeded_at INTEGER NOT NULL
);
CREATE TABLE referral_invoice_applications (
 invoice_id TEXT PRIMARY KEY, mode TEXT NOT NULL, client_id TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount>=0), protected_amount INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('reserved','applied','settled','released','consumed')),
 invoice_item_id TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE referral_allocations (
 invoice_id TEXT NOT NULL REFERENCES referral_invoice_applications(invoice_id),
 award_id TEXT NOT NULL REFERENCES referral_awards(id), amount INTEGER NOT NULL CHECK(amount>0),
 state TEXT NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','applied','settled','released','consumed')),
 PRIMARY KEY(invoice_id,award_id)
);
-- D1 batch is atomic. This guards the aggregate even across two accounts of one person.
CREATE TRIGGER referral_allocation_limit BEFORE INSERT ON referral_allocations
WHEN NEW.state<>'released' AND (
 NEW.amount + COALESCE((SELECT SUM(amount) FROM referral_allocations WHERE award_id=NEW.award_id AND state<>'released'),0)
 > COALESCE((SELECT amount FROM referral_awards WHERE id=NEW.award_id AND state IN ('provisional','valid')),0)
) BEGIN SELECT RAISE(ABORT,'referral_credit_conflict'); END;
CREATE TABLE referral_ledger (
 id TEXT PRIMARY KEY, person_id TEXT NOT NULL, client_id TEXT NOT NULL,
 kind TEXT NOT NULL, amount INTEGER NOT NULL, award_id TEXT, invoice_id TEXT,
 created_at INTEGER NOT NULL, actor TEXT NOT NULL, reason TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX referral_ledger_person ON referral_ledger(person_id,created_at);
CREATE TABLE referral_reviews (
 id TEXT PRIMARY KEY, person_id TEXT NOT NULL, client_id TEXT NOT NULL,
 kind TEXT NOT NULL, created_at INTEGER NOT NULL, evidence TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open', resolution TEXT, resolved_at INTEGER, resolved_by TEXT
);
CREATE INDEX referral_reviews_person ON referral_reviews(person_id,kind,created_at);
CREATE TABLE referral_recoveries (
 id TEXT PRIMARY KEY, award_id TEXT NOT NULL, client_id TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount>0), reason TEXT NOT NULL, evidence TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'preview', approved_by TEXT NOT NULL, expires_at INTEGER NOT NULL,
 invoice_id TEXT, created_at INTEGER NOT NULL
);
CREATE TRIGGER referral_recovery_limit BEFORE UPDATE OF state ON referral_recoveries
WHEN NEW.state IN ('committing','complete','waived') AND OLD.state='preview' AND
 NEW.amount + COALESCE((SELECT SUM(amount) FROM referral_recoveries WHERE award_id=NEW.award_id AND id<>NEW.id AND state IN ('committing','complete','waived')),0)
 > COALESCE((SELECT SUM(amount) FROM referral_allocations WHERE award_id=NEW.award_id AND state IN ('applied','settled','consumed')),0)
BEGIN SELECT RAISE(ABORT,'referral_recovery_conflict'); END;
CREATE TABLE client_notifications (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES coaching_clients(id),
 type TEXT NOT NULL, title_key TEXT NOT NULL, body_key TEXT NOT NULL,
 data TEXT NOT NULL DEFAULT '{}', action TEXT NOT NULL, severity TEXT NOT NULL DEFAULT 'info',
 entity_id TEXT, created_at INTEGER NOT NULL, read_at INTEGER, dismissed_at INTEGER,
 resolved_at INTEGER, requires_action INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX client_notifications_client ON client_notifications(client_id,created_at);
CREATE TABLE referral_audit (
 id TEXT PRIMARY KEY, client_id TEXT, action TEXT NOT NULL, actor TEXT NOT NULL,
 reason TEXT NOT NULL, created_at INTEGER NOT NULL, detail TEXT NOT NULL
);
-- Notices belong to the successful database transition, never to a preview or a
-- manually chosen email-delivery action. Triggers preserve event atomicity.
CREATE TRIGGER notification_plan_published AFTER INSERT ON planner_versions BEGIN
 INSERT INTO client_notifications(id,client_id,type,title_key,body_key,data,action,entity_id,created_at)
 VALUES('plan:'||NEW.id,NEW.client_id,'plan','plan','plan',json_object('kind',NEW.kind,'versionId',NEW.id),NEW.kind,NEW.id,NEW.published_at) ON CONFLICT(id) DO NOTHING;
END;
CREATE TRIGGER notification_checkin_feedback AFTER UPDATE OF reviewed_at,coach_feedback ON coaching_checkins
WHEN NEW.reviewed_at IS NOT NULL AND COALESCE(NEW.coach_feedback,'')<>'' BEGIN
 INSERT INTO client_notifications(id,client_id,type,title_key,body_key,data,action,entity_id,created_at)
 VALUES('feedback:'||NEW.submission_id,NEW.client_id,'feedback','feedback','feedback','{}','checkins',NEW.submission_id,NEW.reviewed_at) ON CONFLICT(id) DO NOTHING;
END;
CREATE TRIGGER notification_nutrition_request AFTER UPDATE OF status ON planner_reviews
WHEN OLD.status='pending' AND NEW.status IN ('approved','declined') BEGIN
 INSERT INTO client_notifications(id,client_id,type,title_key,body_key,data,action,entity_id,created_at)
 VALUES('request:nutrition:'||NEW.id,NEW.client_id,'request','request','request',json_object('kind','nutrition','requestId',NEW.id),'nutrition',NEW.id,NEW.resolved_at) ON CONFLICT(id) DO NOTHING;
END;
CREATE TRIGGER notification_training_request AFTER UPDATE OF state ON training_items
WHEN NEW.kind='request' AND OLD.state='pending' AND NEW.state IN ('approved','declined') BEGIN
 INSERT INTO client_notifications(id,client_id,type,title_key,body_key,data,action,entity_id,created_at)
 VALUES('request:training:'||NEW.id,NEW.client_id,'request','request','request',json_object('kind','training','requestId',NEW.id),'training',NEW.id,NEW.updated_at) ON CONFLICT(id) DO NOTHING;
END;
ALTER TABLE billing_accounts ADD COLUMN payment_method_updated_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE billing_accounts ADD COLUMN mandate_status TEXT;
ALTER TABLE billing_accounts ADD COLUMN mandate_reference TEXT;
ALTER TABLE referral_refunds ADD COLUMN success_source TEXT NOT NULL DEFAULT 'observed';
CREATE TABLE referral_matching_signals (
 person_id TEXT NOT NULL, kind TEXT NOT NULL, digest TEXT NOT NULL,
 PRIMARY KEY(person_id,kind,digest)
);
CREATE INDEX referral_matching_signals_digest ON referral_matching_signals(kind,digest);
-- A code issued before signing keeps its public identity if the signed identity
-- subsequently resolves to an existing lifetime participant.
ALTER TABLE referral_people ADD COLUMN canonical_id TEXT REFERENCES referral_people(id);
CREATE TABLE referral_delivery_events (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, created_at INTEGER NOT NULL
);

-- Manual verification preserves the actual timely submission, including a review
-- completed after the thirty-day window. No provisional award is created here.
CREATE TABLE referral_claim_verifications (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, person_id TEXT NOT NULL,
 code TEXT NOT NULL, input_hash TEXT NOT NULL, submitted_at INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','confirmed','rejected')),
 reviewed_at INTEGER, reviewed_by TEXT, reason TEXT, claim_id TEXT
);
CREATE UNIQUE INDEX referral_verification_pending ON referral_claim_verifications(person_id) WHERE state='pending';
