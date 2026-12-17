-- Private coach reminders. No client messages, push notifications or enrolments.
CREATE TABLE admin_reminder_templates (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL,
 note TEXT NOT NULL DEFAULT '',
 config TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1,
 archived_at INTEGER,
 updated_at INTEGER NOT NULL,
 updated_by TEXT NOT NULL
);
CREATE TABLE admin_reminder_rules (
 id TEXT PRIMARY KEY,
 client_id TEXT NOT NULL REFERENCES coaching_clients(id) ON DELETE CASCADE,
 template_id TEXT,
 title TEXT NOT NULL,
 note TEXT NOT NULL DEFAULT '',
 config TEXT NOT NULL,
 enabled INTEGER NOT NULL DEFAULT 1,
 revision INTEGER NOT NULL DEFAULT 1,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 updated_by TEXT NOT NULL,
 change_token TEXT NOT NULL
);
CREATE INDEX admin_reminder_rules_client ON admin_reminder_rules(client_id,enabled);
CREATE TABLE admin_reminder_items (
 id TEXT PRIMARY KEY,
 client_id TEXT NOT NULL REFERENCES coaching_clients(id) ON DELETE CASCADE,
 rule_id TEXT NOT NULL REFERENCES admin_reminder_rules(id) ON DELETE CASCADE,
 ordinal INTEGER NOT NULL,
 source_key TEXT NOT NULL,
 source TEXT NOT NULL DEFAULT '{}',
 title TEXT NOT NULL,
 note TEXT NOT NULL DEFAULT '',
 due_at INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','done','skipped')),
 completed_at INTEGER,
 snoozed_until INTEGER NOT NULL DEFAULT 0,
 revision INTEGER NOT NULL DEFAULT 1,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 updated_by TEXT NOT NULL,
 UNIQUE(rule_id,source_key),
 UNIQUE(rule_id,ordinal)
);
CREATE UNIQUE INDEX admin_reminder_one_pending ON admin_reminder_items(rule_id) WHERE status='pending';
CREATE INDEX admin_reminder_items_due ON admin_reminder_items(status,due_at);

-- Bring existing client-specific follow-ups into the same queue once.
INSERT INTO admin_reminder_rules(id,client_id,title,note,config,enabled,revision,created_at,updated_at,updated_by,change_token)
 SELECT 'legacy-'||f.id,f.client_id,f.title,'',json_object('trigger','date','startAt',f.due_at,'time','09:00','offsetDays',0,'intervalDays',0,'cadence','completion','endAt',NULL,'endAfterDays',NULL,'maxOccurrences',NULL),1,1,f.updated_at,f.updated_at,f.updated_by,'migration'
 FROM admin_followups f JOIN coaching_clients c ON c.id=f.client_id WHERE c.deleted_at IS NULL;
INSERT INTO admin_reminder_items(id,client_id,rule_id,ordinal,source_key,source,title,note,due_at,status,completed_at,snoozed_until,revision,created_at,updated_at,updated_by)
 SELECT 'legacy-'||f.id,f.client_id,'legacy-'||f.id,0,'date:0','{}',f.title,'',f.due_at,CASE WHEN f.completed_at IS NULL THEN 'pending' ELSE 'done' END,f.completed_at,COALESCE((SELECT until_at FROM admin_task_snoozes WHERE task_id='followup:'||f.id),0),1,f.updated_at,f.updated_at,f.updated_by
 FROM admin_followups f JOIN admin_reminder_rules r ON r.id='legacy-'||f.id;
DELETE FROM admin_task_snoozes WHERE task_id IN (SELECT 'followup:'||f.id FROM admin_followups f JOIN admin_reminder_rules r ON r.id='legacy-'||f.id);
DELETE FROM admin_followups WHERE 'legacy-'||id IN (SELECT id FROM admin_reminder_rules);
