-- 006_accounts: a device row can belong to an account (docs/PLAN-ACCOUNTS.md).
-- Everything a student earned hangs on devices.id, so that row stays the owner of it. With an
-- account it can be opened from several browsers, each with its own row in account_sessions;
-- devices.session_hash then opens nothing anymore.

ALTER TABLE devices ADD COLUMN account_id TEXT;   -- the user id at Supabase
CREATE UNIQUE INDEX devices_account ON devices(account_id);

CREATE TABLE account_sessions (
  session_hash TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX account_sessions_device ON account_sessions(device_id, created_at);
