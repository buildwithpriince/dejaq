-- 008_my_subjects: which of our ready-made subjects a student put on their list, or took off it.
-- Practising one or finishing a mock puts it there too (server/lib/db/mySubjects.ts).

CREATE TABLE my_subjects (
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  mine INTEGER NOT NULL CHECK (mine IN (0, 1)),  -- 0: taken off
  changed_at INTEGER NOT NULL,
  PRIMARY KEY (device_id, subject)
);
