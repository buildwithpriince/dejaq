import { AURA, OWN_PRACTICE_MAX_PER_DAY } from "../../../shared/aura.js";
import { schedule, type PracticeState, type Rating } from "../../../shared/practice.js";
import { OWN_CODE } from "../../../shared/own.js";
import { DAY_MS, istDayStart } from "../../../shared/time.js";
import { addEvent } from "./events.js";
import type { DB } from "./index.js";

const COLUMNS = "question_id AS questionId, rating, due_at AS dueAt, tries, streak";

/** Every practice state of one device (all subjects). */
export function listPracticeStates(db: DB, deviceId: string): PracticeState[] {
  return db
    .prepare(`SELECT ${COLUMNS} FROM practice_state WHERE device_id = ? ORDER BY question_id`)
    .all(deviceId) as PracticeState[];
}

/**
 * Saves a rating and schedules when the card comes back. It earns aura when the card was
 * new or due. Rating one early is fine, but the same card can't be farmed in a loop.
 */
export function ratePracticeQuestion(
  db: DB,
  input: { deviceId: string; questionId: string; subject: string; rating: Rating; now: number },
): PracticeState {
  const { deviceId, questionId, subject, rating, now } = input;
  return db.transaction((): PracticeState => {
    const prev = db
      .prepare(`SELECT ${COLUMNS} FROM practice_state WHERE device_id = ? AND question_id = ?`)
      .get(deviceId, questionId) as PracticeState | undefined;
    const { dueAt, streak } = schedule(prev ?? null, rating, now);
    const tries = (prev?.tries ?? 0) + 1;
    db.prepare(
      `INSERT INTO practice_state (device_id, question_id, rating, due_at, tries, streak)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (device_id, question_id) DO UPDATE SET
         rating = excluded.rating, due_at = excluded.due_at, tries = excluded.tries, streak = excluded.streak`,
    ).run(deviceId, questionId, rating, dueAt, tries, streak);
    if ((!prev || prev.dueAt <= now) && !(OWN_CODE.test(subject) && ownPracticeToday(db, deviceId, now) >= OWN_PRACTICE_MAX_PER_DAY)) {
      const bonus = tries === 2 && rating === "nailed" ? AURA.secondTry : 0;
      addEvent(db, { deviceId, type: "practice", subject, value: AURA.practice + bonus, at: now });
    }
    return { questionId, rating, dueAt, tries, streak };
  })();
}

/** Aura earned today with questions of subjects students added: ours have codes of 8 characters at most. */
const ownPracticeToday = (db: DB, deviceId: string, now: number) =>
  db
    .prepare("SELECT COUNT(*) FROM events WHERE device_id = ? AND type = 'practice' AND created_at >= ? AND created_at < ? AND LENGTH(subject) > 8")
    .pluck()
    .get(deviceId, istDayStart(now), istDayStart(now) + DAY_MS) as number;
