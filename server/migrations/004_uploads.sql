-- 004_uploads: what reading and reviewing uploaded papers needs (docs/SPEC.md sections 5 and 6).
-- file_path holds only a random file name; '' once the file is deleted from disk.

ALTER TABLE uploads ADD COLUMN file_hash TEXT;      -- SHA-256, finds the same paper sent twice
ALTER TABLE uploads ADD COLUMN problem TEXT;        -- why reading failed, as a code
ALTER TABLE uploads ADD COLUMN decided_at INTEGER;  -- admin approved or rejected it
CREATE INDEX uploads_device ON uploads(device_id, created_at);
CREATE INDEX uploads_status ON uploads(status, created_at);

CREATE TABLE ai_usage (
  day TEXT PRIMARY KEY,             -- IST day, e.g. 2026-12-22
  calls INTEGER NOT NULL
);
