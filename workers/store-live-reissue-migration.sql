-- Staged migration: no grant is created by this migration.
-- Queue entries require an operator-confirmed support case and verified original email ownership.
CREATE TABLE IF NOT EXISTS live_reissue_grants (
 request_id TEXT PRIMARY KEY CHECK(length(request_id) BETWEEN 1 AND 100),
 session_id TEXT NOT NULL REFERENCES live_orders(session_id),
 approved_at INTEGER NOT NULL CHECK(approved_at>0),
 approved_by TEXT NOT NULL CHECK(length(approved_by) BETWEEN 1 AND 100),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 500),
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','sending','sent','failed_or_unknown','rejected','revoked')),
 issued_at INTEGER,
 expires_at INTEGER,
 updated_at INTEGER NOT NULL,
 CHECK((issued_at IS NULL AND expires_at IS NULL) OR (issued_at IS NOT NULL AND expires_at=issued_at+86400)),
 UNIQUE(session_id,expires_at)
);
CREATE INDEX IF NOT EXISTS live_reissue_queue_idx ON live_reissue_grants(status,approved_at);
CREATE INDEX IF NOT EXISTS live_reissue_order_idx ON live_reissue_grants(session_id,expires_at);
