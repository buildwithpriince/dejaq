// Preloaded subject data (data/subjects/<code>.json), read once at boot.
// A file that fails validation is skipped and logged, so one bad file can't
// take the whole app down; npm test catches it before it ever ships.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOG } from "../../shared/catalog.js";
import { buildDeck } from "../../shared/practice.js";
import { computeRadar } from "../../shared/radar.js";
import { SubjectFileSchema, validateSubject, type SubjectFile } from "../../shared/subject.js";
import type { SubjectSummary } from "../../shared/types.js";
import { ROOT_DIR } from "./paths.js";

export const SUBJECTS_DIR = join(ROOT_DIR, "data", "subjects");

export type SubjectStore = {
  /** The subject list as a device sees it, given the locked subjects it has declassified and the ones it has practised. */
  summaries: (unlocked: ReadonlySet<string>, started?: ReadonlySet<string>) => SubjectSummary[];
  /** Serialised JSON of each ready subject, so every request sends the same bytes. */
  json: Map<string, string>;
  /** The parsed files, for matching uploaded papers against the syllabus. */
  files: ReadonlyMap<string, SubjectFile>;
  /** Question ids (past questions and AI pool) of each ready subject. */
  questionIds: Map<string, ReadonlySet<string>>;
  /** What LORE KEEPER and SIDE QUEST HERO ask for, per subject. */
  goals: ReadonlyMap<string, Goals>;
};

/** Each entry is done when any one of its questions has been practised. */
export type Goals = { repeats: string[][]; sideQuests: string[][] };

/** Only what practice mode can show counts: a stamp must never be out of reach. */
function goalsOf(subject: SubjectFile): Goals {
  const radar = computeRadar(subject);
  const deck = buildDeck(subject, radar);
  return {
    repeats: radar.repeatOffenders
      .filter((o) => deck.some((c) => c.question.repeatGroup === o.group))
      .map((o) => o.questionIds),
    sideQuests: radar.sideQuests
      .map((t) => deck.filter((c) => c.question.topic === t.topic).map((c) => c.question.id))
      .filter((ids) => ids.length > 0),
  };
}

export function loadSubjects(dir: string = SUBJECTS_DIR): SubjectStore {
  const json = new Map<string, string>();
  const files = new Map<string, SubjectFile>();

  for (const entry of CATALOG) {
    const path = join(dir, `${entry.code}.json`);
    if (!existsSync(path)) continue;
    try {
      const data: unknown = JSON.parse(readFileSync(path, "utf8"));
      const { errors } = validateSubject(data);
      if (errors.length > 0) {
        console.error(`[subjects] ${entry.code}.json skipped: ${errors.length} validation error(s)`);
        continue;
      }
      const subject = SubjectFileSchema.parse(data);
      files.set(entry.code, subject);
      json.set(entry.code, JSON.stringify(subject));
    } catch (err) {
      console.error(`[subjects] ${entry.code}.json skipped:`, err instanceof Error ? err.message : err);
    }
  }

  const details = new Map(
    [...files].map(([code, subject]) => {
      const radar = computeRadar(subject);
      return [
        code,
        {
          papers: radar.basedOn.papers,
          years: radar.basedOn.years,
          questions: subject.questions.length,
          ...(radar.clockIt ? { clockIt: radar.clockIt.topic } : {}),
          repeats: radar.repeatOffenders.length,
        },
      ] as const;
    }),
  );
  const summaries = (unlocked: ReadonlySet<string>, started: ReadonlySet<string> = new Set()) =>
    CATALOG.map((entry): SubjectSummary => {
      const base = { code: entry.code, name: entry.name, shortName: entry.shortName };
      const ready = details.get(entry.code);
      if (entry.access === "locked" && !unlocked.has(entry.code)) {
        // Only the paper count shows through: no count means there is nothing to unlock yet.
        return { ...base, status: "locked", ...(ready ? { papers: ready.papers } : {}) };
      }
      return ready ? { ...base, status: "open", ...ready, started: started.has(entry.code) } : { ...base, status: "soon" };
    });

  const questionIds = new Map(
    [...files].map(([code, s]) => [code, new Set([...s.questions, ...s.aiPool].map((q) => q.id))] as const),
  );

  const goals = new Map([...files].map(([code, s]) => [code, goalsOf(s)] as const));

  return { summaries, json, files, questionIds, goals };
}
