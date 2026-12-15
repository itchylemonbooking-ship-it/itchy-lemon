-- Production order ledger. Isolated from all sandbox databases.
-- Provision only; no live Worker or payment credentials are enabled.
CREATE TABLE IF NOT EXISTS live_checkout_attempts (
 owner_hash TEXT PRIMARY KEY CHECK(length(owner_hash)=64),
 skus TEXT NOT NULL, total_cents INTEGER NOT NULL CHECK(total_cents>0),
 created_at INTEGER NOT NULL, session_id TEXT UNIQUE CHECK(session_id IS NULL OR substr(session_id,1,8)='cs_live_')
);
CREATE TABLE IF NOT EXISTS live_orders (
 session_id TEXT PRIMARY KEY CHECK(substr(session_id,1,8)='cs_live_'),
 owner_hash TEXT NOT NULL CHECK(length(owner_hash)=64), skus TEXT NOT NULL,
 total_cents INTEGER NOT NULL CHECK(total_cents>0), currency TEXT NOT NULL CHECK(currency='eur'),
 paid_at INTEGER NOT NULL, expires_at INTEGER NOT NULL CHECK(expires_at>paid_at),
 mode TEXT NOT NULL CHECK(mode='live'),
 payment_intent_id TEXT NOT NULL UNIQUE,
 status TEXT NOT NULL DEFAULT 'paid' CHECK(status IN ('paid','refunded','disputed','revoked')),
 updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS live_downloads (
 session_id TEXT NOT NULL REFERENCES live_orders(session_id),
 sku TEXT NOT NULL, downloaded_at INTEGER NOT NULL, PRIMARY KEY(session_id,sku)
);
CREATE TABLE IF NOT EXISTS live_email_outbox (
 session_id TEXT PRIMARY KEY REFERENCES live_orders(session_id),
 status TEXT NOT NULL CHECK(status IN ('sending','sent','failed_or_unknown')),
 updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS live_webhook_events (
 event_id TEXT PRIMARY KEY, session_id TEXT NOT NULL,
 event_type TEXT NOT NULL, processed_at INTEGER NOT NULL, outcome TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS live_orders_expiry_idx ON live_orders(expires_at);
CREATE INDEX IF NOT EXISTS live_attempts_created_idx ON live_checkout_attempts(created_at);

-- Immutable acceptance evidence; wording/version must be approved before release.
CREATE TABLE IF NOT EXISTS live_checkout_consents (
 owner_hash TEXT PRIMARY KEY REFERENCES live_checkout_attempts(owner_hash),
 terms_version TEXT NOT NULL, immediate_delivery INTEGER NOT NULL CHECK(immediate_delivery=1),
 withdrawal_ack INTEGER NOT NULL CHECK(withdrawal_ack=1), accepted_at INTEGER NOT NULL
);
