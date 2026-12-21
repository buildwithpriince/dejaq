# Accounts, your own subjects, shared papers

Decided with Prince on 20 Dec 2026. Items marked **(proposed)** are how we suggest doing it, not decided.
All three parts are built (21 Dec 2026), and SPEC.md and CLAUDE.md describe them. Nothing has run against the real
Supabase or Google yet: `docs/SETUP-ACCOUNTS.md` has Prince's steps.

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

Match key: `exam_body + course + branch + semester + subject`. Joining a subject needs all of it. Who has joined
keeps seeing its papers while exam body, course and branch still match, so moving to the next semester closes nothing.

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

Decided: shared with the same course by default. As built in part 2:

- The page that sends a paper says who will see it, with a "keep it private" switch. Papers uploaded for our
  own subjects (`/upload`) stay private as before: sharing is only in subjects students add.
- **Same release, not later:** the wording in the app, on `/privacy` and in CLAUDE.md changed on the same branch.
- Shared: the pages, questions, marks, topics and year. Nobody is ever told who added a paper.
- The student's browser turns a PDF or photos into JPEG pages (`src/lib/pages.ts`), shows every page, and lets them
  cover parts or leave a page out. What is covered is black in the picture before it is sent. The server takes only
  JPEGs, removes camera notes and anything hidden after the picture (`server/lib/pages.ts`), and never sees the original file.
- The pictures are in the table `paper_pages`, not in a storage bucket: they go in the same step as the paper, the
  same check guards both, and the tests run against the real rules. A private paper keeps none.
- Our server checks the login and the match on every picture. No public links.
- The free database holds 500 MB. Pictures stop at 350 MB, about 1,000 papers; `/admin` shows how much is used.

What others see about trust:

- "not checked yet" until another student says "it's the real paper" or sends the same one. Same = most of its
  questions match (`shared/repeats.ts`), not just the same year.
- One report about a name on it, or two reports of any kind, hide a paper from everyone but its student until `/admin`
  decides. "it's fine" brings it back, and the same students can't hide it again. "take it down" deletes the pictures.
- The same exam sent twice counts once.
- Deleting an account, or leaving the subject, deletes its private papers. Shared ones stay without any link to
  the person; the privacy page, the delete button and the leave question say so.

Limits: 12 subjects per student, 20 papers per student and subject, 10 papers and 10 syllabuses an hour, and own
subjects earn practice aura for at most 40 cards a day (their questions can be made up).

Open: a paper can be reported, but the name and the topics of a subject can't yet. The course and semester are what a
student says they are, so "shared with your course" keeps honest people apart, not a determined one.

Known and accepted: repeats are found by comparing words, without AI. Against our hand-marked papers it found 5 of 12
real repeats and no wrong ones, so a student's radar misses some. PDFs with JPEG 2000 pictures can come out empty,
because our security policy blocks that decoder (expected, not tried); the page says to take a photo then.

## Where it lives

Supabase Postgres: `profiles` and `colleges` (part 1, `001_accounts.sql`), then `subjects` (with their topics),
`subject_members`, `papers` (with their questions), `paper_pages`, `paper_confirmations` and `paper_reports`
(part 2, `002_subjects.sql`). The alias, squads, focus, aura and unlocks stay in SQLite, tied to the account id.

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
2. **Subjects and sharing** (built, 21 Dec, branch `own-subjects`): add a subject, topics from a syllabus, uploads for any subject,
   matching, sharing, confirm and report. Changes the "only you see them" wording in the app, the privacy page
   and CLAUDE.md in the same release.
3. **Screens** (built, 21 Dec, branch `new-home`): see below.

### Home, as built in part 3

- **The phone front page was redone on 21 Dec** (Phase 8.6 in `BUILD-PROMPTS.md`): it scrolls now.
- **Phone, first visit** (`src/pages/home/PhoneHome.tsx`): "seen this q before?", drawn papers, "add my papers", and "try an
  example" for the Data Structures radar. "add my papers" goes to the login, to `/subjects` when logged in, or to
  `/upload` while logins are off.
- **Phone, after that:** a stack of cards, yours first, then any of our subjects on your list
  (`mine` in `GET /api/subjects`: added with a tap, practised, or a mock written; see Phase 8.6 in `BUILD-PROMPTS.md`). A tap brings a card out: how many questions repeat, and the three ways in. The count
  comes from the papers of the card that is out, so the others cost nothing.
- **The bar** is full width. The Embarko badge sits in its foot, and `--badge-clear` grows to the bar's height, so every
  page and every fixed button keeps clear of both.
- **PC:** the same story as before, told with made-up questions from many subjects (`src/pages/home/example.ts`), and the
  page says they are made up. The list has your subjects, one to add, and the example.
- **`/subjects`** now also lists our own subjects, the locked ones and the way to send a paper. It works without a login.
- The alias and aura chip is only on the PC home. On phones they are in the passport, one tap away in the bar.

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

- [ ] Create the Supabase project and run both SQL files (`001`, then `002`)
- [ ] Create the Google login key in Google Cloud and turn on Google in Supabase
- [ ] Put the keys in Embarko's App setup tab and in the local `.env`. Never in chat or git
- [ ] Download the college list and load it (`docs/SETUP-ACCOUNTS.md`, step 4)
- [ ] Raise `AI_DAILY_CAP` if the AI plan allows it: the default of 100 calls is about 35 to 50 papers a day
      for everyone together
- [ ] Decide the age rule: Google's Gemini terms ask for users of 18 or older
