// Squad rules shared by the server and the screens (SPEC §6 "Squad").

export const SQUAD_MAX = 12;
export const SQUAD_NAME_MIN = 3;
export const SQUAD_NAME_MAX = 24;
/** Letters, numbers and single separators, so a name can't be blank or break the board. */
export const SQUAD_NAME = /^(?=.{3,24}$)[A-Za-z0-9]+(?:[ _'.&!-][A-Za-z0-9]+)*[!.]?$/;
/** 8 random base32 characters. */
export const SQUAD_CODE = /^[A-Z2-7]{8}$/;
export const SQUAD_ID = /^[0-9a-f]{32}$/;
/** A member as the squad sees them: made from squad and device, so it says nothing outside it. */
export const MEMBER_REF = /^[0-9a-f]{16}$/;
export const POLL_MS = 15_000;

export const QUESTION_REASONS = ["wrong-text", "wrong-topic", "wrong-points", "not-in-syllabus"] as const;
export const ALIAS_REASONS = ["offensive", "real-person", "other"] as const;
export type ReportReason = (typeof QUESTION_REASONS)[number] | (typeof ALIAS_REASONS)[number];
export const REPORT_NOTE_MAX = 200;
