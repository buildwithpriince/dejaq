// Invite rules shared by the server, the screens and the tests (SPEC §5).

/** 10 random base32 characters. */
export const INVITE_CODE = /^[A-Z2-7]{10}$/;

/** Counted invites that make one unlock. */
export const INVITES_PER_UNLOCK = 2;
/** Most unlocks one device can get through invites. */
export const MAX_INVITE_UNLOCKS = 3;
/** Practice questions a new friend rates before the invite counts. */
export const RATINGS_TO_COUNT = 3;
/** Counted invites per network per IST day. */
export const COUNTED_PER_NETWORK_PER_DAY = 3;

/** Unlocks earned through invites, spent or not. */
export const invitesToUnlocks = (counted: number) =>
  Math.min(MAX_INVITE_UNLOCKS, Math.floor(counted / INVITES_PER_UNLOCK));
