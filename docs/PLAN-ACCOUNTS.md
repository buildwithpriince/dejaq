# Accounts, your own subjects, shared papers

Decided with Prince on 20 Dec 2026. Items marked **(proposed)** are how we suggest doing it, not decided.
Part 1 is built (21 Dec 2026) and SPEC.md and CLAUDE.md now describe it. It has not run against the real
Supabase or Google yet: `docs/SETUP-ACCOUNTS.md` has Prince's steps. For parts 2 and 3 this file wins
where it differs from those two.

## Why

déjà q is for students at any college. One student's past papers should help the next student
who sits the same exam, so the app gets more useful with every upload.

## Decided

- Login with Google through Supabase. Phone number optional.
- Profile: alias, college (type to search, pick from a list), and the year and semester.
- A student adds a subject with its topics or its syllabus, then uploads past papers.
- A student at the same university with the same year, semester and subject sees the papers
  others already added.
- Uploads are shared with the same course by default (Prince, 20 Dec, passed on by the Phase 8
  session). The upload screen has a "keep it private" switch, and papers already uploaded stay private.
- Sign-up asks for course and branch as well as semester (Prince, 21 Dec).
- Matching is on the university, or on the college itself if it is autonomous (Prince, 21 Dec).
- A shared paper is "not checked yet" until a second student confirms it, and can be reported (Prince, 21 Dec).
- Students on the same course can open the paper itself, not only its questions: "we are here to help
  students" (Prince, 21 Dec).
- Phone home: option 1, "Drop your papers" (https://claude.ai/artifact/KjRJNzPP8gF54KRog8od47).
  It doesn't lead with any one college's subject. Data Structures becomes the example.

## Sign-up: one short page after Google

| Field | Needed | Why we ask |
|---|---|---|
| Alias | yes, one is suggested | the name others see. The Google name is never shown |
| University or college | yes | finds papers from the same exam |
| Course and branch | yes | Civil and Computer students share a year and semester, but not papers |
| Semester | yes | the year of study follows from it |
| Phone number | no | only if the student wants to give it. Say what it is for, next to the field |

- Looking around and the example need no login. "add my papers" asks for it.
- The semester goes out of date: ask again when a new term starts.

## Who sets the paper

Many colleges belong to one university and sit the same paper, so matching on the college alone
would split students who share an exam. The profile keeps the college, and the match uses the
`exam_body`: the university, or the college itself if it is autonomous.

Match key: `exam_body + course + branch + semester + subject`.

- The year on a paper is the year of the exam. It is never part of the match, because older
  papers are exactly what a student wants.
- The college list is the AISHE directory (Ministry of Education) on AIKosh, under the Open Government
  License - India, loaded into our own table with `npm run colleges:load`. The licence asks us to name
  the source: `/privacy` does. "not listed? add yours" goes to review, so typos don't create second colleges.
- As built, universities and colleges share the `colleges` table, and a profile's `exam_body_id` points
  at either one.

## Adding a subject

1. Type its name. Subjects already added for the same match key come up first, so a second
   student joins one instead of making a copy.
2. Give the topics: one per line, or paste the syllabus or upload it as a file.
3. From a syllabus the AI suggests a topic list and the student edits and confirms it. Never split
   a syllabus on commas (CLAUDE.md, correctness rules).
4. Upload papers. Each question is matched to those topics, as today.

## Sharing papers

Decided: shared with the same course by default.

- The upload page says it before sending: "students on your course will see this paper", with
  a "keep it private" switch. Papers uploaded before this change stay private.
- **Same release, not later:** today the app promises "only you see them" and "the file is deleted once it's read". That wording in the app, the
  privacy page and the privacy rules in CLAUDE.md must change in the release that turns sharing on.
  Sharing never goes live while any of them still says uploads are private.

How it works:

- Share the paper's pages, its questions, marks, topics and year. Who sent it stays hidden **(proposed)**.

Showing the paper safely **(proposed, for part 2)**:

- Keep page images, never the original file: they can't carry scripts, and hidden details such as the
  author or the place of a photo are gone. The student's browser turns a PDF into images before
  sending, because the server has only 256 MB of memory.
- Before sending, the student looks at the pages and confirms there is no name, seat number or
  handwriting on them, and can cover a part of a page. Covering happens in their browser, so we
  never receive what is under it.
- Images live in a private Supabase bucket. Our server checks the login and the match key on every
  request and sends the image itself. No public links, and no page for search engines.
- CLAUDE.md now says "never serve uploads publicly". That still holds: only logged-in students on the
  same course can open a paper. Part 2 writes this exception into the upload rules.
- Some universities may object to their papers being passed on. "report this paper" includes "this
  shouldn't be shared", and a takedown removes the images at once.
- Free storage is limited: shrink each page image, and show Prince how much is used.

What others see about trust:

- A wrong or fake paper would mislead a whole class: show "added by 1 student, not checked yet"
  until a second student uploads the same paper or confirms it, and give everyone "report this paper".
  Enough reports hide it until we review it.
- The same paper uploaded twice is counted once (file hash, and exam body + subject + year + session).
- Deleting an account removes the profile. Shared papers stay without any link to the person;
  the privacy page and the delete screen say so.

## Where it lives

Supabase Postgres: `profiles` and `colleges` (part 1), then `subjects`, `topics`, `papers`, `questions`,
`paper_pages`, `paper_confirmations`, `paper_reports` (part 2). The alias, squads, focus, aura and unlocks stay in
SQLite, tied to the account id.

- Only our server talks to Supabase. The secret key lives in Embarko's App setup tab, never in the
  browser bundle. Row level security is on for every table, with no public policies.
- Keep the `httpOnly` cookie session and the same-origin check. No tokens in localStorage.
- Google sign-in leaves our site and comes back: check `SameSite=Lax`, the `__Host-` cookie, the state
  and PKCE values, and the CSP `form-action` and redirect rules.
- If Supabase is paused or down, the example, focus and squads must still work.
- Phone numbers are never logged, never sent to the AI and never shown to other students.

## Parts

Each part is its own session and branch.

1. **Accounts** (built, 21 Dec): Supabase tables, Google login, sign-up page, college search, moving an
   anonymous device's data into the account, log out, delete my data. Update CLAUDE.md (privacy rule 2, stack,
   identity) and the privacy page.
2. **Subjects and sharing** (Opus 5.5, high): add a subject, topics from a syllabus, uploads for any subject,
   matching, sharing, confirm and report. Changes the "only you see them" wording in the app, the privacy page
   and CLAUDE.md in the same release.
3. **Screens** (Sonnet 5.5, medium): option 1 home with the full-width bar, subject cards, then the PC
   home without Data Structures questions. Replaces the phone home and dock on branch `nav-and-home`;
   the PC top links and the subject tabs there can stay.

### Security review of part 1 (21 Dec)

Read against the rules in CLAUDE.md: login, sessions, merging, the Supabase functions, admin and the account page.
No serious finding. Fixed, each with a test:

| Found | Fix |
|---|---|
| Made-up login codes were passed on to Supabase, which counts them against our server: one person could use up the login for everyone | the way back from Google has its own limit per address |
| A state with letters outside ASCII gave an error 500 | its format is checked first |
| Mock papers running at the same time in several browsers each earned aura after logging in | merging keeps the aura of one (`joinMocks`) |
| A course called "constructor" could not be saved, and `/account?login=constructor` broke the page | only our own words are looked up |

Known and accepted: logging in on a shared PC also moves what the last anonymous person did there into the
account (the login page says so), and a login lasts as long as its cookie (up to 400 days) or until the student logs out: the server sets no end of its own.
Tests after the fixes, against the stand-in for Supabase: 323 unit tests pass, and the whole browser run (3 screen sizes) has 291 passed,
72 skipped by design, 0 failed. The run before it had one failure, the PC offline test: two runs side by side used the same port. It now picks a free one.
Not checked: the real Supabase and Google. Do step 5 of `docs/SETUP-ACCOUNTS.md` before merging.

Done when: every route has its tests (happy path, bad input, no session, wrong user), a student never sees a
private paper or a paper from another match key, and two accounts on the same course see the same shared paper.

## Prince has to do

- [ ] Create the Supabase project
- [ ] Create the Google login key in Google Cloud and turn on Google in Supabase
- [ ] Put the keys in Embarko's App setup tab and in the local `.env`. Never in chat or git
- [ ] Download the college list and load it (`docs/SETUP-ACCOUNTS.md`, step 4)
- [ ] Raise `AI_DAILY_CAP` if the AI plan allows it: the default of 100 calls is about 35 to 50 papers a day
      for everyone together
- [ ] Decide the age rule: Google's Gemini terms ask for users of 18 or older
