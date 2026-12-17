CREATE TABLE client_notification_preferences (
 client_id TEXT PRIMARY KEY REFERENCES coaching_clients(id) ON DELETE CASCADE,
 settings TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL
);
CREATE TABLE client_push_subscriptions (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES coaching_clients(id) ON DELETE CASCADE,
 endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, disabled_at INTEGER, tested_at INTEGER
);
CREATE INDEX client_push_owner ON client_push_subscriptions(client_id,disabled_at);
CREATE TABLE client_push_deliveries (
 notification_id TEXT NOT NULL REFERENCES client_notifications(id) ON DELETE CASCADE,
 subscription_id TEXT NOT NULL REFERENCES client_push_subscriptions(id) ON DELETE CASCADE,
 available_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
 lease_id TEXT, lease_until INTEGER, sent_at INTEGER, cancelled_at INTEGER, last_error TEXT,
 PRIMARY KEY(notification_id,subscription_id)
);
CREATE INDEX client_push_due ON client_push_deliveries(available_at,sent_at,cancelled_at);
-- Historical notices are retained in Updates but do not become a new push backlog.
ALTER TABLE client_notifications ADD COLUMN expires_at INTEGER;
CREATE INDEX client_notifications_unread ON client_notifications(client_id,read_at,resolved_at);
-- A schedule publication is a coach event; client decisions keep the existing Home card.
CREATE TRIGGER notification_coach_schedule AFTER INSERT ON planner_schedule_history
WHEN EXISTS(SELECT 1 FROM planner_schedule_history WHERE client_id=NEW.client_id AND revision<>NEW.revision) BEGIN
 INSERT INTO client_notifications(id,client_id,type,title_key,body_key,data,action,entity_id,created_at)
 VALUES('schedule:'||NEW.client_id||':'||NEW.revision,NEW.client_id,'schedule','schedule','schedule',json_object('revision',NEW.revision),'training',CAST(NEW.revision AS TEXT),NEW.effective_at) ON CONFLICT(id) DO NOTHING;
END;
CREATE TRIGGER notification_additional_passkey AFTER INSERT ON planner_passkeys
WHEN EXISTS(SELECT 1 FROM planner_passkeys WHERE client_id=NEW.client_id AND id<>NEW.id AND revoked_at IS NULL) BEGIN
 INSERT INTO client_notifications(id,client_id,type,title_key,body_key,data,action,entity_id,created_at)
 VALUES('security:add:'||NEW.client_id||':'||substr(NEW.id,1,80),NEW.client_id,'security','security','security',json_object('kind','passkey_added'),'settings',NEW.id,NEW.created_at) ON CONFLICT(id) DO NOTHING;
END;
CREATE TRIGGER notification_removed_passkey AFTER UPDATE OF revoked_at ON planner_passkeys
WHEN OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL BEGIN
 INSERT INTO client_notifications(id,client_id,type,title_key,body_key,data,action,entity_id,created_at)
 VALUES('security:remove:'||NEW.client_id||':'||substr(NEW.id,1,80),NEW.client_id,'security','security','security',json_object('kind','passkey_removed'),'settings',NEW.id,NEW.revoked_at) ON CONFLICT(id) DO NOTHING;
END;
CREATE TRIGGER notification_coach_workout_move AFTER INSERT ON planner_events
WHEN NEW.kind IN ('coach_workout_moved','coach_workout_move_undone','schedule_shift','schedule_skip','schedule_undo') AND NEW.actor NOT LIKE 'client:%' BEGIN
 INSERT INTO client_notifications(id,client_id,type,title_key,body_key,data,action,entity_id,created_at)
 VALUES('schedule-event:'||NEW.id,NEW.client_id,'schedule','schedule','schedule',json_set(NEW.detail,'$.operationId',NEW.subject_id),'training',NEW.subject_id,NEW.created_at) ON CONFLICT(id) DO NOTHING;
END;
