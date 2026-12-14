CREATE TABLE planner_schedule_history (
 client_id TEXT NOT NULL REFERENCES coaching_clients(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL,
 effective_at INTEGER NOT NULL,
 snapshot TEXT NOT NULL,
 PRIMARY KEY(client_id,revision)
);
INSERT INTO planner_schedule_history(client_id,revision,effective_at,snapshot)
 SELECT client_id,revision,0,COALESCE(json_extract(preferences,'$.homeSchedule'),'{}') FROM planner_profiles;
CREATE TRIGGER planner_schedule_profile_insert AFTER INSERT ON planner_profiles BEGIN
 INSERT INTO planner_schedule_history VALUES(NEW.client_id,NEW.revision,NEW.updated_at,COALESCE(json_extract(NEW.preferences,'$.homeSchedule'),'{}'));
END;
CREATE TRIGGER planner_schedule_profile_update AFTER UPDATE ON planner_profiles
 WHEN COALESCE(json_extract(NEW.preferences,'$.homeSchedule'),'{}')<>COALESCE(json_extract(OLD.preferences,'$.homeSchedule'),'{}') BEGIN
 INSERT INTO planner_schedule_history VALUES(NEW.client_id,NEW.revision,NEW.updated_at,COALESCE(json_extract(NEW.preferences,'$.homeSchedule'),'{}'));
END;
CREATE TABLE planner_schedule_state (
 client_id TEXT PRIMARY KEY REFERENCES coaching_clients(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL DEFAULT 0,
 snapshot TEXT NOT NULL,
 operation_id TEXT NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE TABLE planner_schedule_operations (
 client_id TEXT NOT NULL REFERENCES coaching_clients(id) ON DELETE CASCADE,
 id TEXT NOT NULL,
 payload_hash TEXT NOT NULL,
 response TEXT NOT NULL,
 detail TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 PRIMARY KEY(client_id,id)
);
CREATE UNIQUE INDEX training_historical_workout ON training_items(client_id,date,json_extract(snapshot,'$.source.id'))
 WHERE kind='session' AND deleted=0 AND json_extract(snapshot,'$.historicalDate') IS NOT NULL AND json_extract(snapshot,'$.source.kind')='coach';
