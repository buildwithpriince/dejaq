-- 005_focus_squads: focus, aura, squads and reports (docs/SPEC.md section 6).

ALTER TABLE sessions_focus ADD COLUMN phone_down INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions_focus ADD COLUMN counted_ms INTEGER NOT NULL DEFAULT 0;  -- time with the timer on screen
ALTER TABLE sessions_focus ADD COLUMN minutes INTEGER NOT NULL DEFAULT 0;     -- whole minutes of it already handled
CREATE INDEX sessions_focus_device ON sessions_focus(device_id, started_at);

ALTER TABLE squads ADD COLUMN settled_week INTEGER NOT NULL DEFAULT 0;  -- weeks before this one have their MAIN CHARACTER
CREATE INDEX squad_members_device ON squad_members(device_id);

-- A mock paper that was started, so a finished one can be checked against the clock.
CREATE TABLE mock_runs (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  percent INTEGER
);
CREATE INDEX mock_runs_device ON mock_runs(device_id, started_at);

CREATE INDEX reports_status ON reports(status, created_at);

-- Aura for what was done before aura existed. Ratings had no time of their own.
INSERT INTO events (device_id, type, value, created_at)
  SELECT p.device_id, 'practice', 5 * p.tries, d.created_at
    FROM practice_state p JOIN devices d ON d.id = p.device_id;
INSERT INTO events (device_id, type, value, created_at)
  SELECT inviter_id, 'invite', 25, counted_at FROM invite_credits WHERE counted_at IS NOT NULL;
INSERT INTO events (device_id, type, value, meta, created_at)
  SELECT device_id, 'stamp', 100, stamp, earned_at FROM stamps;
