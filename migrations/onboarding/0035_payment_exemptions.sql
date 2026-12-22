CREATE TABLE billing_payment_exemptions (
 client_id TEXT NOT NULL REFERENCES coaching_clients(id),
 mode TEXT NOT NULL CHECK (mode IN ('test','live')),
 state TEXT NOT NULL DEFAULT 'disabled' CHECK (state IN ('disabled','enabling','enabled')),
 version INTEGER NOT NULL DEFAULT 0,
 operation_id TEXT,
 enabled_at INTEGER,
 updated_at INTEGER NOT NULL,
 updated_by TEXT NOT NULL,
 reason TEXT NOT NULL DEFAULT '',
 last_error TEXT,
 lease_id TEXT,
 lease_until INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY (client_id,mode)
);
CREATE INDEX billing_payment_exemptions_pending ON billing_payment_exemptions(mode,state,updated_at);

CREATE TABLE billing_payment_exemption_periods (
 operation_id TEXT PRIMARY KEY,
 client_id TEXT NOT NULL REFERENCES coaching_clients(id),
 mode TEXT NOT NULL CHECK (mode IN ('test','live')),
 started_at INTEGER NOT NULL,
 ended_at INTEGER
);
CREATE INDEX billing_payment_exemption_periods_client ON billing_payment_exemption_periods(client_id,mode,started_at);
CREATE UNIQUE INDEX billing_payment_exemption_periods_open ON billing_payment_exemption_periods(client_id,mode) WHERE ended_at IS NULL;
