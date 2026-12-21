// The squad terminal. Everything about a squad is for its members only: anyone else gets
// the same 403 whether the squad exists or not.

import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { boardStatus, LANDED_AFTER_MS } from "../../shared/focus.js";
import { OWN_CODE } from "../../shared/own.js";
import { MEMBER_REF, SQUAD_CODE, SQUAD_ID, SQUAD_NAME } from "../../shared/squad.js";
import { DAY_MS, istDayStart, istWeekStart } from "../../shared/time.js";
import type { MySquadResponse, SquadLiveResponse, SquadMember, SquadResponse, Title } from "../../shared/types.js";
import { aliasIsClean } from "../lib/aliasFilter.js";
import { auraBetween, auraTotal, focusMinutesSince, longestStreak, practiceCount } from "../lib/db/events.js";
import { latestSession } from "../lib/db/focus.js";
import type { DB } from "../lib/db/index.js";
import {
  createSquad,
  joinSquad,
  memberRef,
  mySquad,
  removeMember,
  rotateCode,
  settleWeeks,
  squadMembers,
  squadOf,
  type SquadRow,
} from "../lib/db/squads.js";
import { HOUR, MINUTE, perDevice } from "../lib/limits.js";
import { requireSession } from "../lib/session.js";

const CreateBody = z.strictObject({ name: z.string().regex(SQUAD_NAME) });
const JoinBody = z.strictObject({ code: z.string().regex(SQUAD_CODE) });
const NoBody = z.strictObject({}).optional();
const Id = z.string().regex(SQUAD_ID);
const Ref = z.string().regex(MEMBER_REF);

/** Squads made, codes tried and links changed per device per hour. */
export const SQUAD_TRIES_PER_HOUR = 20;

export function squadsRouter(db: DB): Router {
  const router = Router();
  const changes = perDevice(SQUAD_TRIES_PER_HOUR, HOUR);

  /** The squad in the URL, if the caller is in it. If not, the answer is already sent. */
  const mine = (req: Request, res: Response): SquadRow | null => {
    const id = Id.safeParse(req.params["id"]);
    if (!id.success || !NoBody.safeParse(req.body).success) {
      res.status(400).json({ error: "bad request" });
      return null;
    }
    const squad = squadOf(db, id.data, req.device!.id);
    if (!squad) res.status(403).json({ error: "members only" });
    return squad ?? null;
  };
  const myOwn = (req: Request, res: Response): SquadRow | null => {
    const squad = mine(req, res);
    if (!squad) return null;
    if (squad.createdBy === req.device!.id) return squad;
    res.status(403).json({ error: "creator only" });
    return null;
  };
  /** Squad mates see a name, so you need one first. */
  const hasAlias = (req: Request, res: Response): boolean => {
    if (req.device!.alias) return true;
    res.status(409).json({ error: "no-alias" });
    return false;
  };

  router.get("/squad", requireSession, (req, res) => {
    const squad = mySquad(db, req.device!.id);
    const body: MySquadResponse = { squad: squad ? { id: squad.id, name: squad.name } : null };
    res.set("Cache-Control", "no-store").json(body);
  });

  router.post("/squads", requireSession, changes, (req, res) => {
    const parsed = CreateBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!hasAlias(req, res)) return;
    const { name } = parsed.data;
    if (!aliasIsClean(name.replace(/[^A-Za-z0-9]+/g, "_"))) {
      res.status(422).json({ error: "not-allowed" });
      return;
    }
    const id = createSquad(db, req.device!.id, name, Date.now());
    if (!id) {
      res.status(409).json({ error: "in-squad" });
      return;
    }
    const body: SquadResponse = { id };
    res.set("Cache-Control", "no-store").status(201).json(body);
  });

  router.post("/squads/join", requireSession, changes, (req, res) => {
    const parsed = JoinBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!hasAlias(req, res)) return;
    const joined = joinSquad(db, req.device!.id, parsed.data.code, Date.now());
    if (joined === "unknown") {
      res.status(404).json({ error: "not found" });
      return;
    }
    if (typeof joined === "string") {
      res.status(409).json({ error: joined });
      return;
    }
    const body: SquadResponse = joined;
    res.set("Cache-Control", "no-store").json(body);
  });

  // Polled every 15 s by everyone who has the board open.
  router.get("/squads/:id/live", requireSession, perDevice(20, MINUTE), (req, res) => {
    const squad = mine(req, res);
    if (!squad) return;
    const now = Date.now();
    settleWeeks(db, squad, now);
    res.set("Cache-Control", "no-store").json(live(db, squad, req.device!.id, now));
  });

  router.delete("/squads/:id/members/me", requireSession, (req, res) => {
    const squad = mine(req, res);
    if (!squad) return;
    removeMember(db, squad, req.device!.id, Date.now());
    res.status(204).end();
  });

  // The old join link stops working too, or they could walk straight back in.
  router.delete("/squads/:id/members/:ref", requireSession, (req, res) => {
    const squad = myOwn(req, res);
    if (!squad) return;
    const ref = Ref.safeParse(req.params["ref"]);
    if (!ref.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const member = squadMembers(db, squad.id).find((m) => memberRef(squad.id, m.deviceId) === ref.data);
    if (!member || member.deviceId === req.device!.id) {
      res.status(404).json({ error: "not found" });
      return;
    }
    removeMember(db, squad, member.deviceId, Date.now());
    rotateCode(db, squad.id);
    res.status(204).end();
  });

  router.post("/squads/:id/rotate-code", requireSession, changes, (req, res) => {
    const squad = myOwn(req, res);
    if (!squad) return;
    res.set("Cache-Control", "no-store").json({ code: rotateCode(db, squad.id) });
  });

  return router;
}

function live(db: DB, squad: SquadRow, deviceId: string, now: number): SquadLiveResponse {
  const [day, week] = [istDayStart(now), istWeekStart(now)];
  let todaySeconds = 0;
  const rows = squadMembers(db, squad.id).map((m) => {
    const session = latestSession(db, m.deviceId);
    const status = boardStatus(session, now);
    const focusing = session !== null && status !== "landed" && status !== "break";
    todaySeconds += 60 * focusMinutesSince(db, m.deviceId, day);
    if (focusing) {
      // The minute that is still running.
      const sinceBeat = Math.min(now - session.lastBeatAt, LANDED_AFTER_MS);
      todaySeconds += Math.min(59, Math.max(0, Math.floor((session.countedMs - session.minutes * 60_000 + sinceBeat) / 1000)));
    }
    const weekAura = auraBetween(db, m.deviceId, week, now + 1);
    const member: SquadMember = {
      ref: memberRef(squad.id, m.deviceId),
      alias: m.alias,
      you: m.deviceId === deviceId,
      creator: m.deviceId === squad.createdBy,
      status,
      // A subject a student added is between them and their course, not their squad.
      subject: focusing && !OWN_CODE.test(session.subject ?? "") ? session.subject : null,
      elapsedMs: status === "landed" || !session ? 0 : now - session.startedAt,
      aura: auraTotal(db, m.deviceId),
      weekAura,
    };
    return {
      member,
      solved: practiceCount(db, m.deviceId),
      improved: weekAura - auraBetween(db, m.deviceId, week - 7 * DAY_MS, week),
      streak: longestStreak(db, m.deviceId),
    };
  });
  const title = (of: "solved" | "improved" | "streak"): Title => {
    const top = rows.reduce<(typeof rows)[number] | null>((a, b) => (b[of] > (a?.[of] ?? 0) ? b : a), null);
    return top && { ref: top.member.ref, value: top[of] };
  };
  return {
    id: squad.id,
    name: squad.name,
    code: squad.code,
    members: rows.map((r) => r.member),
    todaySeconds,
    titles: { solved: title("solved"), improved: title("improved"), streak: title("streak") },
  };
}
