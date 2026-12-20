// Puts the government's list of universities and colleges into Supabase.
//
// Source: AISHE institution directory, Ministry of Education, on AIKosh, under the Open
// Government License - India. The app has to name the source (on /privacy) once this is loaded:
//   https://aikosh.indiaai.gov.in/home/datasets/details/all_universities_as_per_aishe_dashboard.html
//   https://aikosh.indiaai.gov.in/home/datasets/details/all_colleges_as_per_aishe_dashboard_3.html
// Both are Excel files. Open each one and save it as "CSV UTF-8" in raw-papers/ (git-ignored).
//
// Usage: npm run colleges:load -- universities.csv colleges.csv --dry-run   (reads, sends nothing)
//        npm run colleges:load -- universities.csv colleges.csv
// SUPABASE_URL and SUPABASE_SECRET_KEY come from .env. Running it again updates the list.

import { existsSync, readFileSync } from "node:fs";
import { keyOf } from "../shared/account.js";
import { searchText } from "../server/lib/db/profiles.js";
import { makeSupabase } from "../server/lib/db/supabase.js";
import { loadEnv } from "../server/lib/env.js";

const BATCH = 1000;

type Row = {
  kind: "university" | "college";
  name: string;
  name_key: string;
  city: string;
  city_key: string;
  state: string;
  code: string;
  university_code: string | null;
  search: string;
};

/** CSV with quoted fields, "" for a quote, and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endCell = () => (row.push(cell.trim()), (cell = ""));
  const endRow = () => {
    endCell();
    if (row.some((c) => c !== "")) rows.push(row);
    row = [];
  };
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') (cell += '"'), i++;
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") endCell();
    else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  endRow();
  return rows;
}

/** The rows as objects. The header is the first row that has every wanted column. */
function table(csv: string, wanted: Record<string, RegExp>): Record<string, string>[] {
  const rows = parseCsv(csv);
  const at = rows.findIndex((r) => Object.values(wanted).every((w) => r.some((c) => w.test(c))));
  if (at < 0) throw new Error(`no header row with: ${Object.keys(wanted).join(", ")}. First row: ${rows[0]?.join(" | ")}`);
  const columns = Object.entries(wanted).map(([key, w]) => [key, rows[at]!.findIndex((c) => w.test(c))] as const);
  return rows.slice(at + 1).map((r) => Object.fromEntries(columns.map(([key, i]) => [key, r[i] ?? ""])));
}

/** "GOVERNMENT COLLEGE OF ARTS (Id: C-123)" -> "Government College of Arts". Names in mixed case stay. */
export function tidy(name: string): string {
  const plain = name.replace(/\(\s*id\s*:[^)]*\)/gi, "").replace(/[<>]/g, "").replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();
  if (/[a-z]/.test(plain)) return plain;
  return plain
    .toLowerCase()
    .replace(/(^|[\s(./&-])(\p{L})/gu, (_m, before: string, letter: string) => before + letter.toUpperCase())
    .replace(/\b(Of|And|For|The|In|At)\b/g, (w, _g, i: number) => (i === 0 ? w : w.toLowerCase()));
}

const NAME = /^(name|name of (the )?(institution|university|college)|(institution|university|college) name)$/i;
const CODE = /^aishe code$/i;

export function readLists(universitiesCsv: string, collegesCsv: string): { rows: Row[]; skipped: number; noUniversity: number } {
  const rows = new Map<string, Row>();
  const byName = new Map<string, string>();
  let skipped = 0;
  let noUniversity = 0;
  const add = (kind: Row["kind"], r: Record<string, string>, universityCode: string | null) => {
    const name = tidy(r.name!).slice(0, 200);
    const code = r.code!.toUpperCase();
    if (name.length < 3 || !/^[UC]-\d+$/.test(code)) return void (skipped += 1);
    const [city, state] = [tidy(r.city!), tidy(r.state!)];
    rows.set(code, {
      kind, name, name_key: keyOf(name), city, city_key: keyOf(city), state, code,
      university_code: universityCode, search: searchText(name, city, state),
    });
    if (kind === "university") byName.set(keyOf(name), code);
  };
  const place = { name: NAME, code: CODE, city: /^district$/i, state: /^state$/i };
  for (const r of table(universitiesCsv, place)) add("university", r, null);
  for (const r of table(collegesCsv, { ...place, university: /^(affiliated|affiliating) university( name)?$/i })) {
    const code = byName.get(keyOf(tidy(r.university!))) ?? null;
    if (!code) noUniversity += 1;
    add("college", r, code);
  }
  return { rows: [...rows.values()], skipped, noUniversity };
}

async function main() {
  const dry = process.argv.includes("--dry-run");
  const [universities, colleges] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  if (!universities || !colleges) throw new Error("usage: npm run colleges:load -- universities.csv colleges.csv [--dry-run]");
  const { rows, skipped, noUniversity } = readLists(readFileSync(universities, "utf8"), readFileSync(colleges, "utf8"));
  const unis = rows.filter((r) => r.kind === "university");
  console.log(`${unis.length} universities, ${rows.length - unis.length} colleges. Skipped ${skipped} rows. ${noUniversity} colleges without a known university.`);
  for (const r of [...unis.slice(0, 3), ...rows.slice(-3)]) console.log(`  ${r.code}  ${r.name} (${r.city}, ${r.state})${r.university_code ? ` -> ${r.university_code}` : ""}`);
  if (dry) return;

  if (existsSync(".env")) process.loadEnvFile(".env");
  const sb = makeSupabase(loadEnv());
  if (!sb) throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY are not set");
  // Universities go first, in batches of their own: a college needs its university to be there.
  for (const list of [unis, rows.filter((r) => r.kind === "college")]) {
    for (let i = 0; i < list.length; i += BATCH) {
      await sb.rpc("college_import", { p_rows: list.slice(i, i + BATCH) });
      console.log(`  ${Math.min(i + BATCH, list.length)} of ${list.length}`);
    }
  }
  console.log("done.");
}

if (process.argv[1]?.replaceAll("\\", "/").endsWith("scripts/load-colleges.ts")) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
