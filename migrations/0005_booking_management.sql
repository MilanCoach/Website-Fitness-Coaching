-- Private booking links, email-level reschedule counts and durable change progress.

CREATE TABLE IF NOT EXISTS booking_reschedule_counts (email_hash TEXT PRIMARY KEY, reschedules INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS managed_bookings (id TEXT PRIMARY KEY, email_hash TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL, time_zone TEXT NOT NULL, origin TEXT NOT NULL, booking_id TEXT NOT NULL, event_id TEXT, calendar_id TEXT NOT NULL, start_seconds INTEGER NOT NULL, end_seconds INTEGER NOT NULL, zoom_id TEXT, status TEXT NOT NULL DEFAULT 'active', guest_token_hash TEXT NOT NULL UNIQUE, owner_token_hash TEXT NOT NULL UNIQUE, version INTEGER NOT NULL DEFAULT 0, operation_id TEXT, expires_at INTEGER NOT NULL);

CREATE INDEX IF NOT EXISTS managed_bookings_email ON managed_bookings(email_hash);

CREATE TABLE IF NOT EXISTS booking_change_operations (id TEXT PRIMARY KEY, managed_id TEXT NOT NULL, email_hash TEXT NOT NULL, request_key TEXT NOT NULL UNIQUE, input_hash TEXT NOT NULL, token_hash TEXT NOT NULL, role TEXT NOT NULL, kind TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'ready', status TEXT NOT NULL DEFAULT 'pending', source TEXT NOT NULL, replacement TEXT, desired_start INTEGER, desired_zone TEXT, reason TEXT NOT NULL, invite INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, lease_id TEXT, lease_until INTEGER NOT NULL DEFAULT 0, notifications TEXT, result TEXT, error_code TEXT);

CREATE INDEX IF NOT EXISTS booking_change_due ON booking_change_operations(status, lease_until, updated_at);
