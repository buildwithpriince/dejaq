-- 002_practice_queue: what the spaced-repeat queue needs besides rating and due_at.
-- tries = times rated (Phase 6: "nailed it on its second try"), streak = nailed in a row.

ALTER TABLE practice_state ADD COLUMN tries INTEGER NOT NULL DEFAULT 1;
ALTER TABLE practice_state ADD COLUMN streak INTEGER NOT NULL DEFAULT 0;
