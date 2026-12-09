-- Keep a non-sensitive delivery tombstone after mail bodies expire.
ALTER TABLE coaching_clients ADD COLUMN checkin_delivery_channel TEXT;
UPDATE coaching_clients SET checkin_delivery_channel=preferred_channel,
 preferred_channel=CASE WHEN preferred_channel='whatsapp_manual' THEN 'whatsapp' ELSE preferred_channel END;
CREATE TABLE onboarding_mail_deliveries (id TEXT PRIMARY KEY, sent_at INTEGER NOT NULL);
INSERT INTO onboarding_mail_deliveries SELECT id,sent_at FROM onboarding_mail WHERE sent_at IS NOT NULL;
CREATE TRIGGER onboarding_mail_already_delivered BEFORE INSERT ON onboarding_mail
 WHEN EXISTS(SELECT 1 FROM onboarding_mail_deliveries WHERE id=NEW.id)
 BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER onboarding_mail_remember_delivery AFTER UPDATE OF sent_at ON onboarding_mail
 WHEN NEW.sent_at IS NOT NULL
 BEGIN INSERT INTO onboarding_mail_deliveries(id,sent_at) VALUES(NEW.id,NEW.sent_at) ON CONFLICT(id) DO NOTHING; END;

ALTER TABLE billing_price_changes ADD COLUMN contract_id TEXT;
ALTER TABLE billing_pauses ADD COLUMN contract_id TEXT;
ALTER TABLE billing_adjustments ADD COLUMN contract_id TEXT;
-- Attribute historical instructions to the agreement in effect when they were created.
UPDATE billing_price_changes SET contract_id=COALESCE(
 (SELECT json_extract(o.preview,'$.schedule.phases[0].metadata.onboarding_submission') FROM billing_operations o WHERE o.id=billing_price_changes.operation_id),
 (SELECT s.id FROM onboarding_submissions s WHERE s.client_id=billing_price_changes.client_id AND s.kind='contract' AND s.created_at<=billing_price_changes.created_at ORDER BY s.created_at DESC,s.id LIMIT 1),
 (SELECT a.contract_id FROM billing_accounts a WHERE a.client_id=billing_price_changes.client_id AND a.mode=billing_price_changes.mode));
UPDATE billing_pauses SET contract_id=COALESCE(
 (SELECT json_extract(o.preview,'$.schedule.phases[0].metadata.onboarding_submission') FROM billing_operations o WHERE o.id=billing_pauses.operation_id),
 (SELECT s.id FROM onboarding_submissions s WHERE s.client_id=billing_pauses.client_id AND s.kind='contract' AND s.created_at<=billing_pauses.created_at ORDER BY s.created_at DESC,s.id LIMIT 1),
 (SELECT a.contract_id FROM billing_accounts a WHERE a.client_id=billing_pauses.client_id AND a.mode=billing_pauses.mode));
UPDATE billing_adjustments SET contract_id=COALESCE(
 (SELECT p.contract_id FROM billing_pauses p WHERE p.id=billing_adjustments.source_id),
 (SELECT json_extract(o.preview,'$.schedule.phases[0].metadata.onboarding_submission') FROM billing_operations o WHERE o.id=billing_adjustments.source_id),
 (SELECT s.id FROM onboarding_submissions s WHERE s.client_id=billing_adjustments.client_id AND s.kind='contract' AND s.created_at<=billing_adjustments.created_at ORDER BY s.created_at DESC,s.id LIMIT 1),
 (SELECT a.contract_id FROM billing_accounts a WHERE a.client_id=billing_adjustments.client_id AND a.mode=billing_adjustments.mode));
CREATE INDEX billing_prices_contract ON billing_price_changes(client_id,mode,contract_id,effective_date);
CREATE INDEX billing_pauses_contract ON billing_pauses(client_id,mode,contract_id,start_date);
CREATE INDEX billing_adjustments_contract ON billing_adjustments(client_id,mode,contract_id,state,period_start);

ALTER TABLE coaching_cancellations ADD COLUMN reversed_at INTEGER;
ALTER TABLE coaching_cancellations ADD COLUMN reversed_operation_id TEXT;
UPDATE coaching_cancellations SET contract_id=(SELECT s.id FROM onboarding_submissions s
 WHERE s.client_id=coaching_cancellations.client_id AND s.kind='contract' AND s.created_at<=coaching_cancellations.received_at
 ORDER BY s.created_at DESC,s.id LIMIT 1) WHERE contract_id IS NULL AND client_id IS NOT NULL AND status='processed';
-- Repair notices already reversed by a completed continuation agreement.
UPDATE coaching_cancellations SET status='reversed',
 reversed_operation_id=(SELECT u.id FROM billing_operations u JOIN billing_accounts a ON a.client_id=u.client_id AND a.mode=u.mode
  WHERE u.client_id=coaching_cancellations.client_id AND u.kind='undo_cancellation' AND u.state='complete'
   AND u.created_at>=COALESCE(coaching_cancellations.processed_at,coaching_cancellations.received_at)
   AND a.contract_id=coaching_cancellations.contract_id ORDER BY u.created_at DESC LIMIT 1),
 reversed_at=(SELECT MAX(u.completed_at) FROM billing_operations u JOIN billing_accounts a ON a.client_id=u.client_id AND a.mode=u.mode
  WHERE u.client_id=coaching_cancellations.client_id AND u.kind='undo_cancellation' AND u.state='complete'
   AND u.created_at>=COALESCE(coaching_cancellations.processed_at,coaching_cancellations.received_at)
   AND a.contract_id=coaching_cancellations.contract_id)
 WHERE status='processed' AND EXISTS(SELECT 1 FROM billing_operations u JOIN billing_accounts a ON a.client_id=u.client_id AND a.mode=u.mode
  WHERE u.client_id=coaching_cancellations.client_id AND u.kind='undo_cancellation' AND u.state='complete'
   AND u.created_at>=COALESCE(coaching_cancellations.processed_at,coaching_cancellations.received_at)
   AND a.contract_id=coaching_cancellations.contract_id);
