-- Staged migration. Apply only to the independent live order ledger.
-- Insert only the final, approved, customer-facing text; never seed a draft.
CREATE TABLE IF NOT EXISTS live_terms_versions (
 version TEXT PRIMARY KEY CHECK(length(version) BETWEEN 1 AND 64),
 content TEXT NOT NULL CHECK(length(content) BETWEEN 1 AND 50000),
 content_sha256 TEXT NOT NULL CHECK(length(content_sha256)=64),
 approved_at INTEGER NOT NULL CHECK(approved_at>0)
);
CREATE TRIGGER IF NOT EXISTS live_terms_no_update BEFORE UPDATE ON live_terms_versions BEGIN SELECT RAISE(ABORT,'Terms versions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS live_terms_no_delete BEFORE DELETE ON live_terms_versions BEGIN SELECT RAISE(ABORT,'Terms versions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS live_terms_no_replace BEFORE INSERT ON live_terms_versions WHEN EXISTS (SELECT 1 FROM live_terms_versions WHERE version=NEW.version) BEGIN SELECT RAISE(ABORT,'Terms versions are immutable'); END;
