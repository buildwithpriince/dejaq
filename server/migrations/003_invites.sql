-- 003_invites: an invite only counts after real activity (docs/SPEC.md section 5).
-- The alias and the practice ratings are already stored; opening a radar was not.

ALTER TABLE invite_credits ADD COLUMN radar_opened_at INTEGER;
CREATE INDEX invite_credits_inviter ON invite_credits(inviter_id);
