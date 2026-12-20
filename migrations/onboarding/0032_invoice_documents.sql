ALTER TABLE client_notification_preferences ADD COLUMN invoice_email_enabled_at INTEGER;

-- Issuance, rather than payment success, creates the app notice. Updating a
-- snapshot refreshes the payment status without making an opened notice unread.
CREATE TRIGGER notification_invoice_insert AFTER INSERT ON billing_snapshots
WHEN NEW.kind='invoice' AND NEW.client_id IS NOT NULL AND NEW.status<>'draft'
 AND json_extract(NEW.data,'$.invoice_pdf') IS NOT NULL BEGIN
 INSERT INTO client_notifications(id,client_id,type,title_key,body_key,data,action,entity_id,created_at)
 VALUES('invoice:'||NEW.mode||':'||NEW.id,NEW.client_id,'invoice','invoice','invoice',
 json_object('invoiceId',NEW.id,'mode',NEW.mode,'number',json_extract(NEW.data,'$.number'),'total',NEW.amount,'currency',NEW.currency,'status',NEW.status),
 'invoices',NEW.id,COALESCE(json_extract(NEW.data,'$.status_transitions.finalized_at')*1000,NEW.created_at)) ON CONFLICT(id) DO NOTHING;
END;
CREATE TRIGGER notification_invoice_update AFTER UPDATE ON billing_snapshots
WHEN NEW.kind='invoice' AND NEW.client_id IS NOT NULL AND NEW.status<>'draft'
 AND json_extract(NEW.data,'$.invoice_pdf') IS NOT NULL BEGIN
 INSERT INTO client_notifications(id,client_id,type,title_key,body_key,data,action,entity_id,created_at)
 VALUES('invoice:'||NEW.mode||':'||NEW.id,NEW.client_id,'invoice','invoice','invoice',
 json_object('invoiceId',NEW.id,'mode',NEW.mode,'number',json_extract(NEW.data,'$.number'),'total',NEW.amount,'currency',NEW.currency,'status',NEW.status),
 'invoices',NEW.id,COALESCE(json_extract(NEW.data,'$.status_transitions.finalized_at')*1000,NEW.created_at)) ON CONFLICT(id) DO NOTHING;
 UPDATE client_notifications SET data=json_object('invoiceId',NEW.id,'mode',NEW.mode,'number',json_extract(NEW.data,'$.number'),'total',NEW.amount,'currency',NEW.currency,'status',NEW.status)
 WHERE id='invoice:'||NEW.mode||':'||NEW.id AND client_id=NEW.client_id;
END;
-- Existing invoices remain accessible, without creating an unread backlog.
INSERT INTO client_notifications(id,client_id,type,title_key,body_key,data,action,entity_id,created_at,read_at)
SELECT 'invoice:'||mode||':'||id,client_id,'invoice','invoice','invoice',
 json_object('invoiceId',id,'mode',mode,'number',json_extract(data,'$.number'),'total',amount,'currency',currency,'status',status),
 'invoices',id,created_at,CAST(strftime('%s','now') AS INTEGER)*1000
FROM billing_snapshots WHERE kind='invoice' AND client_id IS NOT NULL AND status<>'draft'
 AND json_extract(data,'$.invoice_pdf') IS NOT NULL ON CONFLICT(id) DO NOTHING;
