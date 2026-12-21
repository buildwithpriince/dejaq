// Accounts: what a student tells us about their course, and how two students are found to
// sit the same paper (docs/PLAN-ACCOUNTS.md). Used by the form and checked again on the server.

import { istDay } from "./time.js";

/** Only our own pages, so a login link can't send anyone to another site. */
export const NEXT_PATH = /^\/(?!\/)[A-Za-z0-9/_-]{0,100}$/;
export const COLLEGE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export const SEMESTER_MAX = 12;
export const COURSE_MAX = 60;
export const COLLEGE_NAME_MAX = 120;
export const PLACE_MAX = 60;
/** Colleges one account can add to the list. */
export const COLLEGES_PER_ACCOUNT = 3;
/** Fewer letters than this match half the country. */
/** The most the search gives back (supabase/migrations/003_college_search.sql). */
export const COLLEGE_SEARCH_MAX = 20;
export const COLLEGE_SEARCH_MIN = 2;

/** An optional "+" and 10 to 15 digits, once spaces, dots, dashes and brackets are gone. */
export const PHONE = /^\+?[0-9]{10,15}$/;
export const cleanPhone = (typed: string) => typed.replace(/[\s().-]/g, "");

type Course = { name: string; semesters: number; branches: readonly string[] };

const ENGINEERING = [
  "Computer Science and Engineering",
  "Information Technology",
  "Artificial Intelligence and Data Science",
  "Electronics and Communication",
  "Electrical",
  "Mechanical",
  "Civil",
  "Chemical",
] as const;
const SCIENCE = ["Computer Science", "Mathematics", "Physics", "Chemistry", "Statistics", "Botany", "Zoology", "Microbiology"] as const;
const ARTS = ["English", "Economics", "History", "Political Science", "Psychology", "Sociology"] as const;

/** A short hand-written list to pick from. Anything else can be typed. */
export const COURSES: readonly Course[] = [
  { name: "B.E. / B.Tech", semesters: 8, branches: ENGINEERING },
  { name: "Diploma in Engineering", semesters: 6, branches: ENGINEERING },
  { name: "BCA", semesters: 8, branches: [] },
  { name: "B.Sc", semesters: 8, branches: SCIENCE },
  { name: "B.Com", semesters: 8, branches: [] },
  { name: "BBA", semesters: 8, branches: [] },
  { name: "BA", semesters: 8, branches: ARTS },
  { name: "B.Pharm", semesters: 8, branches: [] },
  { name: "LLB", semesters: 10, branches: [] },
  { name: "M.E. / M.Tech", semesters: 4, branches: ENGINEERING },
  { name: "MCA", semesters: 4, branches: [] },
  { name: "M.Sc", semesters: 4, branches: SCIENCE },
  { name: "M.Com", semesters: 4, branches: [] },
  { name: "MBA", semesters: 4, branches: [] },
  { name: "MA", semesters: 4, branches: ARTS },
];

/** "B.Sc. (Maths & Stats)" -> "b sc maths and stats": lower case, words only, one space between them. */
export const keyOf = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("&", " and ")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

// What students write for the courses and branches above.
const SAME: Record<string, string> = {
  be: "b e b tech",
  "b e": "b e b tech",
  btech: "b e b tech",
  "b tech": "b e b tech",
  me: "m e m tech",
  "m e": "m e m tech",
  mtech: "m e m tech",
  "m tech": "m e m tech",
  bsc: "b sc",
  msc: "m sc",
  bcom: "b com",
  mcom: "m com",
  "b a": "ba",
  "m a": "ma",
  bpharm: "b pharm",
  cse: "computer science and engineering",
  "computer engineering": "computer science and engineering",
  "computer science engineering": "computer science and engineering",
  "computer science and engg": "computer science and engineering",
  it: "information technology",
  "ai and ds": "artificial intelligence and data science",
  aids: "artificial intelligence and data science",
  ec: "electronics and communication",
  ece: "electronics and communication",
  "electronics and communication engineering": "electronics and communication",
  ee: "electrical",
  "electrical engineering": "electrical",
  "mechanical engineering": "mechanical",
  mech: "mechanical",
  "civil engineering": "civil",
  "chemical engineering": "chemical",
  cs: "computer science",
  maths: "mathematics",
};

/** The same course or branch gives the same key, however it was typed. */
export const studyKey = (text: string) => {
  const key = keyOf(text);
  return Object.hasOwn(SAME, key) ? SAME[key]! : key; // hasOwn: "constructor" is on every object
};

/** First half of the calendar year or second: colleges start new semesters around January and July. */
const term = (ms: number) => {
  const [year, month] = istDay(ms).split("-").map(Number) as [number, number];
  return year * 2 + (month > 6 ? 1 : 0);
};
/** True when a new term began since the student told us their semester. */
export const semesterIsOld = (setAt: number, now: number) => term(now) !== term(setAt);

export const yearOfStudy = (semester: number) => Math.ceil(semester / 2);

/** A place to study: a university, or a college that usually belongs to one. */
export type College = {
  id: string;
  kind: "university" | "college";
  name: string;
  /** District or city, and the state. Either can be "". */
  city: string;
  state: string;
  university: { id: string; name: string } | null;
};

export type Profile = {
  college: College;
  /** Who sets the paper: the university, or the college itself. */
  examBody: { id: string; name: string };
  course: string;
  /** "" when the course has no branches. */
  branch: string;
  semester: number;
  phone: string | null;
  semesterSetAt: number;
};

/** GET and PUT /api/account. profile = null until the sign-up page is filled in. */
export type AccountResponse = { signedIn: false } | { signedIn: true; profile: Profile | null; askSemester: boolean };
export type SaveProfileRequest = {
  collegeId: string;
  examBodyId: string;
  course: string;
  branch: string;
  semester: number;
  phone: string | null;
};
export type LoginResponse = { url: string };
export type CollegesResponse = { colleges: College[] };
export type AddCollegeRequest = { name: string; city: string; universityId: string | null };
export type AddCollegeResponse = { college: College };

/** Colleges students added, for /admin. */
export type AdminCollegesResponse = { on: boolean; colleges: (College & { students: number })[] };

/** Why a login didn't work, as it comes back in the address: /account?login=... */
export const LOGIN_PROBLEMS = ["cancelled", "expired", "failed"] as const;
export type LoginProblem = (typeof LOGIN_PROBLEMS)[number];
