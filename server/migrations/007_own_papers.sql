-- 007_own_papers: papers for subjects students add (docs/PLAN-ACCOUNTS.md, part 2). The row here is
-- only the job: sent, being read, done or failed. What was read is kept at Supabase.

ALTER TABLE uploads ADD COLUMN session TEXT;                      -- endsem, midsem or remedial; null: one of our subjects
ALTER TABLE uploads ADD COLUMN shared INTEGER NOT NULL DEFAULT 0;
