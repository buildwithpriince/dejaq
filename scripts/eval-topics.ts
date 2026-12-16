// npm run eval [subject]
//
// Measures the topic matching that uploads use, with the same function, prompt and
// model (server/lib/readPaper.ts matchTopics), on 40 hand-labelled past questions. The
// labels are not sent: the AI gets only the question texts and the syllabus list.
//
// Needs AI_PROVIDER, AI_MODEL and AI_API_KEY in .env. Makes 3 AI calls.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { evalSet, scoreMatches } from "../shared/evalTopics.js";
import { istDay } from "../shared/time.js";
import { LOW_CONFIDENCE, NEAR_TIE, type TopicMatch } from "../shared/upload.js";
import { makeAi } from "../server/lib/ai.js";
import { loadEnv } from "../server/lib/env.js";
import { ROOT_DIR } from "../server/lib/paths.js";
import { matchTopics } from "../server/lib/readPaper.js";
import { loadSubjects } from "../server/lib/subjects.js";

const PER_CALL = 14; // about one exam paper, like a real upload

const dotenv = join(ROOT_DIR, ".env");
if (existsSync(dotenv)) process.loadEnvFile(dotenv);

const code = process.argv[2] ?? "ds";
const subject = loadSubjects().files.get(code);
const env = loadEnv();
const ai = makeAi(env);
if (!subject) stop(`No data for subject "${code}".`);
if (!ai) stop("Set AI_PROVIDER, AI_MODEL and AI_API_KEY in .env first (see .env.example).");

const questions = evalSet(subject);
const options: TopicMatch[][] = [];
for (let i = 0; i < questions.length; i += PER_CALL) {
  const texts = questions.slice(i, i + PER_CALL).map((q) => q.text);
  options.push(...(await matchTopics(ai, texts, subject.syllabusTopics)));
  console.log(`matched ${options.length} of ${questions.length}`);
}

const r = scoreMatches(questions, options);
const of = (n: number, total: number) => `${n} of ${total}${total > 0 ? ` (${Math.round((n / total) * 100)}%)` : ""}`;
console.log(`
${subject.name}, ${env.AI_MODEL}, ${istDay()}
${r.total} hand-labelled questions, ${subject.syllabusTopics.length} topics to choose from

First guess right:            ${of(r.right, r.total)}
  counting our second label:  ${of(r.rightEither, r.total)}
Sent to the "not sure" picker: ${of(r.asked, r.total)}  (confidence under ${LOW_CONFIDENCE}, or the top two within ${NEAR_TIE})
Wrong guesses caught by it:   ${of(r.caught, r.wrong)}
  with the right topic offered: ${of(r.caughtWithAnswer, r.caught)}
Wrong and not caught:         ${of(r.missed.length, r.total)}`);
for (const { question, guess } of r.missed) console.log(`  ${question.id}: we say "${question.topic}", it says "${guess}"`);

function stop(why: string): never {
  console.error(why);
  process.exit(1);
}
