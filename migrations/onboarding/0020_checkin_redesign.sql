CREATE TABLE checkin_question_settings (
 client_id TEXT PRIMARY KEY REFERENCES coaching_clients(id),
 snapshot TEXT NOT NULL DEFAULT '{}', revision INTEGER NOT NULL DEFAULT 1,
 updated_at INTEGER NOT NULL
);
CREATE TABLE checkin_drafts (
 invite_id TEXT PRIMARY KEY REFERENCES onboarding_invites(id),
 client_id TEXT NOT NULL REFERENCES coaching_clients(id),
 snapshot TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
 updated_at INTEGER NOT NULL
);
CREATE INDEX checkin_draft_client ON checkin_drafts(client_id);
ALTER TABLE nutrition_attachments ADD COLUMN purpose TEXT NOT NULL DEFAULT 'nutrition';
ALTER TABLE nutrition_attachments ADD COLUMN checkin_invite_id TEXT;
CREATE INDEX checkin_attachment_owner ON nutrition_attachments(client_id,checkin_invite_id,purpose);
ALTER TABLE coaching_clients ADD COLUMN checkin_timezone TEXT NOT NULL DEFAULT 'Europe/Berlin';
ALTER TABLE coaching_checkins ADD COLUMN coach_feedback TEXT NOT NULL DEFAULT '';
