-- Official plan rows are append-only. Current is the greatest sequence per client/kind.
CREATE TABLE planner_profiles (
 client_id TEXT PRIMARY KEY REFERENCES coaching_clients(id), enabled INTEGER NOT NULL DEFAULT 0,
 preferences TEXT NOT NULL DEFAULT '{"language":"en","massUnit":"g","weightUnit":"kg","theme":"system"}',
 guides TEXT NOT NULL DEFAULT '{}', revision INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL, updated_by TEXT NOT NULL
);
CREATE TABLE planner_versions (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES coaching_clients(id), kind TEXT NOT NULL CHECK(kind IN ('nutrition','training')),
 sequence INTEGER NOT NULL, title TEXT NOT NULL, plan TEXT NOT NULL, author TEXT NOT NULL,
 published_at INTEGER NOT NULL, request_id TEXT NOT NULL UNIQUE, base_version_id TEXT,
 review_id TEXT UNIQUE, manifest_key TEXT NOT NULL, UNIQUE(client_id,kind,sequence)
);
CREATE INDEX planner_versions_client ON planner_versions(client_id,kind,sequence DESC);
CREATE TRIGGER planner_versions_immutable_update BEFORE UPDATE ON planner_versions BEGIN SELECT RAISE(ABORT,'Issued plans are immutable'); END;
CREATE TRIGGER planner_versions_immutable_delete BEFORE DELETE ON planner_versions BEGIN SELECT RAISE(ABORT,'Issued plans are immutable'); END;
CREATE TABLE planner_diaries (
 client_id TEXT NOT NULL REFERENCES coaching_clients(id), date TEXT NOT NULL, snapshot TEXT NOT NULL,
 revision INTEGER NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(client_id,date)
);
CREATE TABLE planner_diary_history (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, date TEXT NOT NULL, revision INTEGER NOT NULL,
 snapshot TEXT NOT NULL, actor TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE(client_id,date,revision)
);
CREATE TABLE planner_templates (
 id TEXT PRIMARY KEY, client_id TEXT, scope TEXT NOT NULL CHECK(scope IN ('coach','client')), kind TEXT NOT NULL,
 title TEXT NOT NULL, snapshot TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, author TEXT NOT NULL
);
CREATE INDEX planner_templates_client ON planner_templates(client_id,scope,kind);
CREATE TABLE planner_reviews (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, base_version_id TEXT NOT NULL REFERENCES planner_versions(id),
 snapshot TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending',
 submitted_at INTEGER NOT NULL, submitted_by TEXT NOT NULL, resolved_at INTEGER, resolved_by TEXT, issued_version_id TEXT
);
CREATE INDEX planner_reviews_status ON planner_reviews(status,client_id,submitted_at);
CREATE TABLE planner_events (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, subject_id TEXT, kind TEXT NOT NULL,
 actor TEXT NOT NULL, created_at INTEGER NOT NULL, detail TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX planner_events_client ON planner_events(client_id,created_at);
CREATE TABLE planner_foods (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, food TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, author TEXT NOT NULL
);
CREATE TABLE planner_workout_sets (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, identity TEXT NOT NULL, fingerprint TEXT NOT NULL,
 date TEXT NOT NULL, snapshot TEXT NOT NULL, imported_at INTEGER NOT NULL, imported_by TEXT NOT NULL,
 source TEXT NOT NULL, UNIQUE(client_id,identity)
);
CREATE INDEX planner_workout_sets_period ON planner_workout_sets(client_id,date);
CREATE TABLE planner_workout_notes (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
 content TEXT NOT NULL, filename TEXT, source TEXT NOT NULL, created_at INTEGER NOT NULL, author TEXT NOT NULL
);
CREATE TABLE planner_sync_receipts (
 version_id TEXT PRIMARY KEY REFERENCES planner_versions(id), digest TEXT NOT NULL,
 files INTEGER NOT NULL, bytes INTEGER NOT NULL, completed_at INTEGER NOT NULL
);
CREATE TABLE planner_enrolments (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
 created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER, consumed_by TEXT, revoked_at INTEGER,
 created_by TEXT NOT NULL, recovery INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE planner_passkeys (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, public_key TEXT NOT NULL, counter INTEGER NOT NULL,
 transports TEXT NOT NULL, device_type TEXT NOT NULL, backed_up INTEGER NOT NULL,
 label TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER, revoked_at INTEGER
);
CREATE INDEX planner_passkeys_client ON planner_passkeys(client_id,revoked_at);
CREATE TABLE planner_auth_challenges (
 id TEXT PRIMARY KEY, client_id TEXT, challenge TEXT NOT NULL, kind TEXT NOT NULL,
 enrolment_id TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 used_at INTEGER, consumed_by TEXT
);
CREATE TABLE planner_sessions (
 token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL, last_activity_at INTEGER NOT NULL, revoked_at INTEGER
);

CREATE TABLE planner_checkin_access (
 token_hash TEXT PRIMARY KEY, invite_id TEXT NOT NULL, client_id TEXT NOT NULL, expires_at INTEGER NOT NULL
);
