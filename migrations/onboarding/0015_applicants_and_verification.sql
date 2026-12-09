CREATE TABLE coaching_applicants (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL, email TEXT NOT NULL, whatsapp_phone TEXT,
 contact_method TEXT NOT NULL, contact_other TEXT NOT NULL DEFAULT '',
 appointment_at INTEGER, meeting_url TEXT NOT NULL DEFAULT '', booking_reference TEXT, managed_id TEXT,
 booking_state TEXT NOT NULL DEFAULT 'requested', email_verified_at INTEGER,
 name_checked INTEGER NOT NULL DEFAULT 0, email_checked INTEGER NOT NULL DEFAULT 0,
 contact_outcome TEXT NOT NULL DEFAULT '', whatsapp_checked INTEGER NOT NULL DEFAULT 0,
 whatsapp_verified_at INTEGER, status TEXT NOT NULL DEFAULT 'applicant',
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, reviewed_by TEXT,
 expires_at INTEGER NOT NULL
);
CREATE INDEX coaching_applicants_status ON coaching_applicants(status,created_at);
CREATE INDEX coaching_applicants_email ON coaching_applicants(email);

ALTER TABLE coaching_clients ADD COLUMN whatsapp_verified_at INTEGER;
ALTER TABLE coaching_clients ADD COLUMN whatsapp_verified_phone TEXT;

CREATE TABLE coaching_whatsapp_verifications (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL, phone TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 verified_at INTEGER, revoked_at INTEGER
);
CREATE INDEX coaching_whatsapp_client ON coaching_whatsapp_verifications(client_id,created_at);

ALTER TABLE planner_enrolments ADD COLUMN phone TEXT;
ALTER TABLE planner_enrolments ADD COLUMN email TEXT;
ALTER TABLE planner_enrolments ADD COLUMN code_requested_at INTEGER;
ALTER TABLE planner_enrolments ADD COLUMN code_expires_at INTEGER;
ALTER TABLE planner_enrolments ADD COLUMN code_generation INTEGER NOT NULL DEFAULT 0;
ALTER TABLE planner_enrolments ADD COLUMN delivery_mode TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE planner_enrolments ADD COLUMN code_request_window INTEGER NOT NULL DEFAULT 0;
ALTER TABLE planner_enrolments ADD COLUMN code_request_count INTEGER NOT NULL DEFAULT 0;
