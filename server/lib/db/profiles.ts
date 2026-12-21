// Student profiles and colleges, at Supabase. The functions themselves are in
// supabase/migrations/001_accounts.sql.

import { z } from "zod";
import { COLLEGE_ID, COLLEGES_PER_ACCOUNT, keyOf, studyKey, type College, type Profile, type SaveProfileRequest } from "../../../shared/account.js";
import type { Supabase } from "./supabase.js";

const id = z.string().regex(COLLEGE_ID);
const CollegeRow = z.object({
  id,
  kind: z.enum(["university", "college"]),
  name: z.string(),
  city: z.string(),
  state: z.string(),
  university: z.object({ id, name: z.string() }).nullable(),
});
const ProfileRow = z.object({
  college: CollegeRow,
  examBody: z.object({ id, name: z.string() }),
  course: z.string(),
  branch: z.string(),
  semester: z.number().int(),
  phone: z.string().nullable(),
  semesterSetAt: z.number(),
});
const Queue = z.array(CollegeRow.extend({ students: z.number().int() }));

export const getStudyProfile = async (sb: Supabase, accountId: string): Promise<Profile | null> =>
  ProfileRow.nullable().parse(await sb.rpc("profile_get", { p_account: accountId }));

/** False when the college or the exam body isn't one we know. */
export const saveStudyProfile = async (sb: Supabase, accountId: string, p: SaveProfileRequest): Promise<boolean> =>
  z.boolean().parse(
    await sb.rpc("profile_save", {
      p_account: accountId,
      p_college: p.collegeId,
      p_exam_body: p.examBodyId,
      p_course: p.course,
      p_course_key: studyKey(p.course),
      p_branch: p.branch,
      p_branch_key: studyKey(p.branch),
      p_semester: p.semester,
      p_phone: p.phone,
    }),
  );

export const searchColleges = async (sb: Supabase, accountId: string, typed: string): Promise<College[]> =>
  z.array(CollegeRow).parse(await sb.rpc("college_search", { p_words: keyOf(typed).split(" ").filter(Boolean).slice(0, 8), p_account: accountId }));

/** Adds a college that isn't on the list, or gives back the one that was already there. Null when it can't. */
export const addCollege = async (
  sb: Supabase,
  accountId: string,
  c: { name: string; city: string; universityId: string | null },
): Promise<College | null> =>
  CollegeRow.nullable().parse(
    await sb.rpc("college_add", {
      p_account: accountId,
      p_name: c.name,
      p_name_key: keyOf(c.name),
      p_city: c.city,
      p_city_key: keyOf(c.city),
      p_search: searchText(c.name, c.city, ""),
      p_university: c.universityId,
      p_max: COLLEGES_PER_ACCOUNT,
    }),
  );

export const collegeQueue = async (sb: Supabase) => Queue.parse(await sb.rpc("college_queue", {}));

/** Puts a student's college on the list, or moves its students to a listed one. */
export const decideCollege = async (sb: Supabase, collegeId: string, sameAs: string | null): Promise<boolean> =>
  z.boolean().parse(await sb.rpc("college_decide", { p_id: collegeId, p_same_as: sameAs }));

const SMALL = new Set(["of", "the", "and", "for", "in", "at"]);
/** What a search looks through: the name, its initials (with and without "of"), the place, and other short names. */
export function searchText(name: string, city: string, state: string, more: string[] = []): string {
  const words = keyOf(name).split(" ");
  const initials = (list: string[]) => (list.length > 1 ? list.map((w) => [...w][0]).join("") : "");
  return [...new Set([...words, initials(words), initials(words.filter((w) => !SMALL.has(w))), ...keyOf([city, state, ...more].join(" ")).split(" ")])].filter(Boolean).join(" ");
}
