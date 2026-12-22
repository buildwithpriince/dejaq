-- 010_plans: a student's exam countdown for one subject (shared/plan.ts SavedPlanSchema).
-- Kept with the device, so every browser logged in to the same account sees the same plan.
-- skip and done are JSON lists of topic keys, checked by zod before they are written.

CREATE TABLE plans (
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  exam TEXT NOT NULL,
  made TEXT NOT NULL,
  skip TEXT NOT NULL,
  done TEXT NOT NULL,
  changed_at INTEGER NOT NULL,
  PRIMARY KEY (device_id, subject)
);
