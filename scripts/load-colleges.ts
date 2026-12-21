// Puts the government's list of universities and colleges into Supabase.
//
// Source: AISHE institution directory, Ministry of Education, on AIKosh, under the Open
// Government License - India. /privacy names the source:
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

/** The rows as objects. The header is the first row that has every wanted column. A column in `extra` may be missing. */
function table(csv: string, wanted: Record<string, RegExp>, extra: Record<string, RegExp>): Record<string, string>[] {
  const rows = parseCsv(csv);
  const at = rows.findIndex((r) => Object.values(wanted).every((w) => r.some((c) => w.test(c))));
  if (at < 0) throw new Error(`no header row with: ${Object.keys(wanted).join(", ")}. First row: ${rows[0]?.join(" | ")}`);
  const columns = Object.entries({ ...wanted, ...extra }).map(([key, w]) => [key, rows[at]!.findIndex((c) => w.test(c))] as const);
  return rows.slice(at + 1).map((r) => Object.fromEntries(columns.map(([key, i]) => [key, r[i] ?? ""])));
}

/** "GOVERNMENT COLLEGE OF ARTS (Id: C-123)" -> "Government College of Arts". Names in mixed case stay. */
export function tidy(name: string): string {
  const plain = name.replace(/\(\s*id\s*:[^)]*\)/gi, "").replace(/[<>]/g, "").replace(/\s+/g, " ").replace(/\s*,\s*(?=\S)/g, ", ").trim();
  // "BADLA VIVEKANANDA B.Ed COLLEGE" counts as capitals too.
  if ((plain.match(/\p{Ll}/gu)?.length ?? 0) > (plain.match(/\p{L}/gu)?.length ?? 0) / 5) return plain;
  return plain
    .toLowerCase()
    .replace(/(^|[\s(./&-])(\p{L})/gu, (_m, before: string, letter: string) => before + letter.toUpperCase())
    .replace(/\b(Of|And|For|The|In|At)\b/g, (w, _g, i: number) => (i === 0 ? w : w.toLowerCase()))
    .replace(/(?<![\p{L}'’])[B-DF-HJ-NP-TV-XZ][b-df-hj-np-tv-xz]{1,4}(?!\p{L})/gu, (w) => (TITLES.test(w) ? w : w.toUpperCase()));
}
/** A word without vowels is an abbreviation ("SRM", "JSS"), except these. */
const TITLES = /^(Dr|Mr|Mrs|Sr|Jr|St|Smt|Sri|Mt|Pt|Ltd|Pvt|Dt|Dist)$/;

/** "https://www.aktu.ac.in/home" -> ["aktu"]: often the short name everyone uses, which the full name doesn't have. */
export function siteWords(website: string): string[] {
  const host = /^(?:https?:\/\/)?([a-z0-9.-]+)/i.exec(website.trim())?.[1]?.toLowerCase() ?? "";
  if (!host.includes(".")) return [];
  return host.split(/[.-]/).filter((w) => w.length > 1 && w.length <= 30 && !/^(www\d?|ac|co|com|edu|gov|govt|in|info|net|nic|org|res|site|sites|google|blogspot|wordpress|weebly)$/.test(w));
}

// What students type that the ministry's list doesn't say.
const SHORT: [RegExp, string][] = [
  [/\bindian institute of technology\b/, "iit"],
  [/\bnational institute of technology\b/, "nit"],
  [/\binstitute of information technology\b/, "iiit"],
  [/\bindian institute of management\b/, "iim"],
  [/\ball india institute of medical sciences?\b/, "aiims"],
  [/\bmaharaja sayajirao university\b/, "msu"],
];
const OTHER_NAMES = [
  ["mumbai", "bombay"], ["bengaluru", "bangalore"], ["chennai", "madras"], ["kolkata", "calcutta"], ["vadodara", "baroda"],
  ["pune", "poona"], ["mysuru", "mysore"], ["prayagraj", "allahabad"], ["varanasi", "banaras", "benares"], ["gurugram", "gurgaon"],
  ["thiruvananthapuram", "trivandrum"], ["kochi", "ernakulam", "cochin"], ["kozhikode", "calicut"], ["mangaluru", "mangalore"],
  ["puducherry", "pondicherry"], ["visakhapatnam", "vizag"], ["odisha", "orissa"], ["belagavi", "belgaum"], ["tiruchirappalli", "trichy"],
];
/** Short names for what the name says, and the other name of the city. */
export function alsoKnownAs(...parts: string[]): string[] {
  const words = keyOf(parts.join(" "));
  const has = new Set(words.split(" "));
  return [
    ...SHORT.filter(([said]) => said.test(words)).map(([, short]) => short),
    ...OTHER_NAMES.filter((names) => names.some((n) => has.has(n))).flat().filter((n) => !has.has(n)),
  ];
}

const NAME = /^(name|name of (the )?(institution|university|college)|(institution|university|college) name)$/i;
const CODE = /^aishe code$/i;

export function readLists(universitiesCsv: string, collegesCsv: string): { rows: Row[]; skipped: number; noUniversity: number } {
  const rows = new Map<string, Row>();
  const byName = new Map<string, string>();
  let skipped = 0;
  let noUniversity = 0;
  const codes = new Set<string>();
  const add = (kind: Row["kind"], r: Record<string, string>, universityCode: string | null) => {
    const name = tidy(r.name!).slice(0, 200);
    const code = r.code!.toUpperCase();
    if (name.length < 3 || !/^[UC]-\d+$/.test(code)) return void (skipped += 1);
    const [city, state] = [tidy(r.city!), tidy(r.state!)];
    rows.set(code, {
      kind, name, name_key: keyOf(name), city, city_key: keyOf(city), state, code,
      university_code: universityCode, search: searchText(name, city, state, [...siteWords(r.website!), ...alsoKnownAs(name, city, state)]),
    });
    if (kind === "university") byName.set(keyOf(name), code), codes.add(code);
  };
  const place = { name: NAME, code: CODE, city: /^district$/i, state: /^state$/i };
  const website = /^web ?(site|url)$/i;
  for (const r of table(universitiesCsv, place, { website })) add("university", r, null);
  const university = /^((affiliated|affiliating) university( name)?|university name)$/i;
  for (const r of table(collegesCsv, { ...place, university }, { website, universityCode: /^(affiliated )?university aishe code$/i })) {
    // The code is certain; names are written differently in the two lists.
    const given = r.universityCode!.toUpperCase();
    const code = codes.has(given) ? given : (byName.get(keyOf(tidy(r.university!))) ?? null);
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
