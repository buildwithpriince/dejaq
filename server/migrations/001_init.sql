-- 001_init: schema from docs/SPEC.md section 7.
-- Connection PRAGMAs (foreign_keys, WAL) are set in server/lib/db/index.ts, not here.

CREATE TABLE devices (
  id TEXT PRIMARY KEY,              -- random 16-byte hex
  session_hash TEXT NOT NULL UNIQUE,
  alias TEXT,                       -- as typed, shown to users
  alias_key TEXT UNIQUE,            -- lower(alias): case-insensitive uniqueness, portable SQL
  uses_real_name INTEGER NOT NULL DEFAULT 0,
  invite_code TEXT NOT NULL UNIQUE,
  invited_by TEXT REFERENCES devices(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE unlocks (
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  subject TEXT NOT NULL, via TEXT NOT NULL CHECK (via IN ('invite','contribution')),
  created_at INTEGER NOT NULL, PRIMARY KEY (device_id, subject)
);
CREATE TABLE invite_credits (
  inviter_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  invitee_id TEXT NOT NULL UNIQUE REFERENCES devices(id) ON DELETE CASCADE,
  counted_at INTEGER
);
CREATE TABLE squads (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, join_code TEXT NOT NULL UNIQUE,
  created_by TEXT REFERENCES devices(id) ON DELETE SET NULL, created_at INTEGER NOT NULL
);
CREATE TABLE squad_members (
  squad_id TEXT NOT NULL REFERENCES squads(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL, PRIMARY KEY (squad_id, device_id)
);
CREATE TABLE sessions_focus (
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  subject TEXT, kind TEXT NOT NULL CHECK (kind IN ('focus','break')),
  started_at INTEGER NOT NULL, last_beat_at INTEGER NOT NULL, ended_at INTEGER
);
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  type TEXT NOT NULL,   -- focus_minute | practice | mock | stamp | invite
  subject TEXT, value INTEGER NOT NULL DEFAULT 0, meta TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX events_device_time ON events(device_id, created_at);
CREATE TABLE practice_state (
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL, rating TEXT NOT NULL, due_at INTEGER NOT NULL,
  PRIMARY KEY (device_id, question_id)
);
CREATE TABLE stamps (
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  stamp TEXT NOT NULL, earned_at INTEGER NOT NULL, PRIMARY KEY (device_id, stamp)
);
CREATE TABLE uploads (
  id TEXT PRIMARY KEY, device_id TEXT REFERENCES devices(id) ON DELETE SET NULL,
  subject TEXT NOT NULL, year INTEGER, file_path TEXT NOT NULL, mime TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('personal','contribution')),
  status TEXT NOT NULL CHECK (status IN ('processing','ready','pending_review','approved','rejected','failed')),
  extracted_json TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE reports (
  id TEXT PRIMARY KEY, device_id TEXT REFERENCES devices(id) ON DELETE SET NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('question','alias')),
  target_id TEXT NOT NULL, reason TEXT NOT NULL, note TEXT,
  status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL
);
CREATE TABLE invite_ip_limits (
  ip_prefix_hash TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL,
  PRIMARY KEY (ip_prefix_hash, day)
);
