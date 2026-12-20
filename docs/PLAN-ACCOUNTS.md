# Accounts, your own subjects, shared papers

Decided with Prince on 20 Dec 2026. Items marked **(proposed)** are not decided yet.
Where this differs from SPEC.md or CLAUDE.md, this file wins once part 1 starts; part 1
updates those two files.

## Why

déjà q is for students at any college. One student's past papers should help the next student
who sits the same exam, so the app gets more useful with every upload.

## Decided

- Login with Google through Supabase. Phone number optional.
- Profile: alias, college (type to search, pick from a list), and the year and semester.
- A student adds a subject with its topics or its syllabus, then uploads past papers.
- A student at the same university with the same year, semester and subject sees the papers
  others already added.
- Phone home: option 1, "Drop your papers" (https://claude.ai/artifact/KjRJNzPP8gF54KRog8od47).
  It doesn't lead with any one college's subject. Data Structures becomes the example.

## Sign-up: one short page after Google

| Field | Needed | Why we ask |
|---|---|---|
| Alias | yes, one is suggested | the name others see. The Google name is never shown |
| University or college | yes | finds papers from the same exam |
| Course and branch **(proposed)** | yes | Civil and Computer students share a year and semester, but not papers |
| Semester | yes | the year of study follows from it |
| Phone number | no | only if the student wants to give it. Say what it is for, next to the field |

- Looking around and the example need no login. "add my papers" asks for it.
- The semester goes out of date: ask again when a new term starts.

## Who sets the paper (proposed)

Many colleges belong to one university and sit the same paper, so matching on the college alone
would split students who share an exam. The profile keeps the college, and the match uses the
`exam_body`: the university, or the college itself if it is autonomous.

Match key: `exam_body + course + branch + semester + subject`.

- The year on a paper is the year of the exam. It is never part of the match, because older
  papers are exactly what a student wants.
- The college list needs an open dataset we are allowed to use (to find in part 1), loaded into
  our own table. "not listed? add yours" goes to review, so typos don't create second colleges.

## Adding a subject

1. Type its name. Subjects already added for the same match key come up first, so a second
   student joins one instead of making a copy.
2. Give the topics: one per line, or paste the syllabus or upload it as a file.
3. From a syllabus the AI suggests a topic list and the student edits and confirms it. Never split
   a syllabus on commas (CLAUDE.md, correctness rules).
4. Upload papers. Each question is matched to those topics, as today.

## Sharing papers (proposed)

Today the app promises "only you see them, and the file is deleted once it's read".

- Share the questions, marks, topics and year. Never the file, and never who sent it.
- The upload page says it before sending: "students on your course will see these questions", with
  a "keep it private" switch. Papers uploaded before this change stay private.
- A wrong or fake paper would mislead a whole class: show "added by 1 student, not checked yet"
  until a second student uploads the same paper or confirms it, and give everyone "report this paper".
  Enough reports hide it until we review it.
- The same paper uploaded twice is counted once (file hash, and exam body + subject + year + session).
- Deleting an account removes the profile. Shared questions stay without any link to the person;
  the privacy page and the delete screen say so.

## Where it lives

Supabase Postgres: `profiles`, `exam_bodies`, `colleges`, `subjects`, `topics`, `papers`, `questions`,
`paper_confirmations`, `paper_reports`. Squads, focus, aura and unlocks stay in SQLite, tied to the account id.

- Only our server talks to Supabase. The secret key lives in Embarko's App setup tab, never in the
  browser bundle. Row level security is on for every table, with no public policies.
- Keep the `httpOnly` cookie session and the same-origin check. No tokens in localStorage.
- Google sign-in leaves our site and comes back: check `SameSite=Lax`, the `__Host-` cookie, the state
  and PKCE values, and the CSP `form-action` and redirect rules.
- If Supabase is paused or down, the example, focus and squads must still work.
- Phone numbers are never logged, never sent to the AI and never shown to other students.

## Parts

Each part is its own session and branch.

1. **Accounts** (Opus 5.5, high): Supabase tables, Google login, sign-up page, college search, moving an
   anonymous device's data into the account, log out, delete my data. Update CLAUDE.md (privacy rule 2, stack,
   identity) and the privacy page.
2. **Subjects and sharing** (Opus 5.5, high): add a subject, topics from a syllabus, uploads for any subject,
   matching, sharing, confirm and report.
3. **Screens** (Sonnet 5.5, medium): option 1 home with the full-width bar, subject cards, then the PC
   home without Data Structures questions. Replaces the phone home and dock on branch `nav-and-home`;
   the PC top links and the subject tabs there can stay.

Done when: every route has its tests (happy path, bad input, no session, wrong user), a student never sees a
private paper or a paper from another match key, and two accounts on the same course see the same shared paper.

## Prince has to do

- [ ] Create the Supabase project
- [ ] Create the Google login key in Google Cloud and turn on Google in Supabase
- [ ] Put the keys in Embarko's App setup tab and in the local `.env`. Never in chat or git
- [ ] Raise `AI_DAILY_CAP` if the AI plan allows it: the default of 100 calls is about 35 to 50 papers a day
      for everyone together
- [ ] Decide the age rule: Google's Gemini terms ask for users of 18 or older
