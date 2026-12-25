PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS accounts (
  account_id TEXT PRIMARY KEY,
  channel TEXT NOT NULL,
  subject TEXT NOT NULL UNIQUE,
  rc_app_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS revenuecat_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  app_user_id TEXT NOT NULL,
  received_at TEXT NOT NULL,
  payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS revenuecat_event_sync (
  event_id TEXT PRIMARY KEY REFERENCES revenuecat_events(event_id),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0),
  next_attempt_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS revenuecat_event_sync_due
  ON revenuecat_event_sync (completed_at, next_attempt_at, event_id);

-- Legacy receipts do not record whether reconciliation finished. Replay every
-- missing work row against current provider truth without altering old receipts.
INSERT INTO revenuecat_event_sync (event_id, next_attempt_at)
SELECT event_id, received_at FROM revenuecat_events AS receipt
WHERE NOT EXISTS (
  SELECT 1 FROM revenuecat_event_sync AS work WHERE work.event_id = receipt.event_id
);

CREATE TABLE IF NOT EXISTS entitlement_sources (
  account_id TEXT NOT NULL,
  lookup_key TEXT NOT NULL,
  source TEXT NOT NULL,
  product_id TEXT,
  permanent INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (account_id, lookup_key, source),
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS entitlement_snapshots (
  account_id TEXT PRIMARY KEY,
  entitlements_json TEXT NOT NULL,
  permanent_json TEXT NOT NULL,
  synced_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS entitlement_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  entitlements_json TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
);
