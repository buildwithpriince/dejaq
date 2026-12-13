// Checks every data/subjects/*.json against SPEC §3 (see shared/subject.ts).
// Usage: npm run validate:data            (all subjects)
//        npm run validate:data -- ds      (one subject)
// Exits 1 if any subject has errors. Warnings are listed but do not fail.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { validateSubject, paperRequiredMarks, SubjectFileSchema } from "../shared/subject.js";

const dir = join(import.meta.dirname, "..", "data", "subjects");
const only = process.argv.slice(2);
const files = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .filter((f) => only.length === 0 || only.includes(f.replace(/\.json$/, "")));

if (files.length === 0) {
  console.error("no subject files found");
  process.exit(1);
}

let failed = false;
for (const file of files) {
  const data: unknown = JSON.parse(readFileSync(join(dir, file), "utf8"));
  const { errors, warnings } = validateSubject(data);
  console.log(`\n${file}: ${errors.length === 0 ? "OK" : `${errors.length} error(s)`}`);

  const parsed = SubjectFileSchema.safeParse(data);
  if (parsed.success) {
    const s = parsed.data;
    for (const p of s.papers) {
      const n = s.questions.filter((q) => q.paperId === p.paperId).length;
      const req = paperRequiredMarks(p, s.questions);
      console.log(`  ${p.paperId}: ${n} questions, required marks ${req} / ${p.maxMarks}`);
    }
    console.log(`  ${s.syllabusTopics.length} syllabus topics, ${s.aiPool.length} AI questions`);
  }
  for (const e of errors) console.log(`  ERROR ${e}`);
  for (const w of warnings) console.log(`  todo  ${w}`);
  if (errors.length > 0) failed = true;
}
process.exit(failed ? 1 : 0);
