-- 009_daily_counts: visits and taps as totals (server/lib/db/numbers.ts). No row belongs to anybody:
-- there is no device, alias, account or address in here, and nothing that could be joined to one.

CREATE TABLE daily_counts (
  day TEXT NOT NULL,                                   -- IST day, YYYY-MM-DD
  hour INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23), -- IST hour
  what TEXT NOT NULL,                                  -- 'page:home', 'subject:ds', 'did:start-mock', 'visit:new'
  screen TEXT NOT NULL CHECK (screen IN ('phone', 'pc')),
  times INTEGER NOT NULL,                              -- how often
  people INTEGER NOT NULL,                             -- browsers that did it for the first time that day
  PRIMARY KEY (day, hour, what, screen)
);
