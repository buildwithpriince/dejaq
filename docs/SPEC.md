# déjà q — product spec (submission v1)

Tagline: **you've seen this question before.**
Positioning: know the pattern, then cover the syllabus.

## 1. Scope

### In v1 (by 31 Dec 2026)
- Home that starts with your own papers; our subjects (3 open, 3 locked) are on `/subjects`
- Subject radar: topic × year heatmap, marks weight, repeat offenders, question style
- Wrapped: tap-through story of a subject's radar
- Receipt: printable radar + story share card
- Mock paper (from PYQs, uploads and a pre-generated AI question pool)
- Practice mode + syllabus coverage meter
- Alias onboarding (random Gen-Z alias, real name opt-in)
- Unlocks: invite 2 friends OR contribute a pre-2023 paper
- Upload your own papers → personal radar
- Squad terminal: live "locked in" board, focus timer, top flyers by lifetime aura (with a "this week" tab)
- Passport: cover that opens, data page, visa page with stamps (badges)
- Break game: Paper Toss (unlocks after 45 focus min, hard stop at 15 min)
- Privacy page, delete-my-data, leave-squad

### Later (after results, 9 Jan 2027)
Model answers, YouTube links per topic, more games,
college-level leaderboards, more universities. Accounts came earlier than planned:
they are built (§4), and `docs/PLAN-ACCOUNTS.md` has the parts still to come.

## 2. Subjects

| Subject | Code | Status at launch |
|---|---|---|
| Data Structures | ds | open |
| Object Oriented Programming with Java | oopj | open |
| Applied Maths III | am3 | open |
| Combinatorial Methods | cm | locked |
| Electronics | elec | locked |
| Communication Skills | comm | locked |

Papers available: 2024, 2025, 2026 for each. Pre-2023 papers come from contributions.

## 3. Data pipeline (offline, before launch)

Preloaded subjects are processed once, offline, and committed as JSON.
At runtime the radar needs no AI call. This makes it fast, cheap and safe.

1. Put scans/PDFs in `raw-papers/<subject>/` (git-ignored).
2. Claude Code reads the PDFs directly (no AI key needed) and writes
   `data/subjects/<code>.json` (schema below). Prince reviews every `[?]`,
   topic and suggested repeat group by hand.
3. `npm run validate:data` (`scripts/validate-subjects.ts`, checks in
   `shared/subject.ts`) refuses the file if any check below fails; the same
   check runs in `npm test`. Stats are computed at read time by `shared/radar.ts`.
4. Claude Code writes a pool of ~20 "AI-written, PYQ style" questions per
   subject and 3–5 key points per question, also reviewed by hand, stored in
   the same file.

### Paper and question schema
```ts
type Paper = {
  paperId: string;       // "ds-2025-endsem": subject + year + session, always unique
  year: number;
  session: "endsem" | "midsem" | "remedial";
  maxMarks: number;      // marks a student actually has to answer, e.g. 60
  sections: { name: string; attempt: number; of: number }[]; // top-level questions; all compulsory so far
  choiceGroups: { id: string; attempt: number; of: number }[];
  // an OR pair is { attempt: 1, of: 2 }; "answer any two" of three parts is { attempt: 2, of: 3 }.
  // Choice is always modelled here; a section with attempt < of is rejected.
};

type Question = {
  id: string;            // "ds-2025-endsem-q3b"
  paperId: string;
  qno: string;           // "3(b)", normalised from Q3/3)/(b)/(ii) styles
  section?: string;
  choiceGroup?: string;  // questions in an OR pair or an "attempt any k of n" set share this
  text: string;          // maths as LaTeX between $…$
  marks: number;
  unit: string;
  topic: string;         // main topic, normalised against the syllabus list
  topic2?: string;       // optional second topic for near-ties ("BST" + "AVL trees")
  style: "theory" | "code" | "numerical" | "diagram";
  source: "pyq" | "upload" | "ai";
  repeatGroup?: string;  // same id for the same question asked again in another paper
  hasFigure?: boolean;   // diagram/circuit/table in the original: show "see original" crop
  figureCrop?: string;   // path to a cropped image of the original question
  unclear?: boolean;     // scan was hard to read; text contains [?] where unsure
};
```

### Validation (the extraction script refuses to save if any check fails)
- For every paper: required marks (each choiceGroup counted as attempt × marks of one
  option) must equal `maxMarks`.
- Every question's `topic` must exist in the subject's syllabus list.
- No two papers share a `paperId`; no two questions share an `id`.
- Every `repeatGroup` spans at least two different `paperId`s.

### Subject file
```ts
type SubjectFile = {
  code: string; name: string; years: number[];
  papers: Paper[];
  syllabusTopics: { unit: string; topic: string; inCurrentSyllabus: boolean }[];
  // written by hand as a list, never split automatically from a syllabus paragraph
  questions: Question[];
  aiPool: Question[];
  keyPoints: Record<string, string[]>;  // questionId -> 3–5 revision bullet points
};
```

### Derived stats (computed in `shared/radar.ts`, used by client and server)
All marks maths uses **required marks**: a question inside a choice set counts as
marks × attempt / of (an OR pair counts half each). Without this a 60-mark paper
with choices looks like 90 marks and every percentage is wrong.

- `heat[topic][year]` = required marks for that topic in that year
- `marksShare[topic]` = topic required marks / total `maxMarks` across papers
- `presence[topic]` = years the topic appeared / years available
- `repeatOffenders` = repeatGroups with 2+ years, sorted by count then marks
- `styleSplit` = % of marks by style
- `sideQuests` = syllabus topics with zero appearances
- "clock it" headline = the topic with the highest presence, ties broken by marks share
- Topics with `inCurrentSyllabus: false` are greyed out and never pushed in
  mocks, practice or Wrapped.

### Honest numbers
Three papers is a small sample. Every stat shows its count next to any
percentage ("asked in 3 of 3 papers"), and every radar shows "based on N papers".
The syllabus screen shows "N topics" so a wrongly split topic is visible.

Repeat detection: the AI suggests `repeatGroup` during extraction and shows both
question texts side by side; Prince confirms by hand. "Explain stack" and
"implement a stack using an array" are not repeats. No runtime fuzzy matching in v1.

## 4. Identity and privacy

- On first visit: `POST /api/session` creates a device row and sets the session
  cookie (see CLAUDE.md security rules).
- Onboarding step 1 is the alias. The dice generates
  `<adjective>_<noun>_<10–99>` from:
  - adjectives: lowkey, sleepy, chaotic, quiet, midnight, caffeinated, certified,
    unbothered, lofi, silent, rent_free, speedrun
  - nouns: topper, owl, coder, backbencher, panda, samosa, chai, menace, legend,
    nerd, goblin, mango
  Pairs that don't fit in 20 characters are left out (`shared/alias.ts`).
- Suggestions to "steal" are generated, not hardcoded real people.
- "Use my real name instead" is off by default. When on, show:
  "your squad will see this name".
- Aliases are unique (case-insensitive, enforced by the `alias_key` column). The server re-checks the regex, then
  normalises number-for-letter swaps (0→o, 1→i, 3→e, 4→a, 5→s, 7→t, @→a) and
  removes `_` before checking a blocklist of offensive words (`server/lib/aliasFilter.ts`).
  Short words that also sit inside normal words and names only count on their own.
- **Accounts are optional.** Everything works with an anonymous device. "log in" on the passport and
  the alias page opens `/account`: Google login (our server asks Google, Supabase keeps the user), then one form with alias, college
  (search, or add yours), who sets the exam paper (a university, or the college itself if it is
  autonomous), course, branch, semester and an optional phone number.
- Logging in keeps what the browser did: a first login turns the anonymous device into the account,
  and a login to an existing account joins the two without counting anything twice. The same account
  works on up to 10 browsers.
- The semester is asked again when a new term starts (January and July, IST).
- **Your own subjects** (`/subjects`, needs a login): any subject, any university. A name and a topic list, typed or
  sorted from a syllabus by the AI and confirmed by the student. Students with the same exam body, course,
  branch and semester find it and can join. It gets the same radar, repeats, mock, practice, Wrapped and receipt, plus
  a papers page. Papers are shared with the course unless kept private; others see pages, questions and topics,
  never who added them, and can say "it's the real paper" or report it. Rules: `docs/PLAN-ACCOUNTS.md`.
- Without the two `SUPABASE_*` and two `GOOGLE_CLIENT_*` variables no login shows anywhere. When Supabase is down,
  only the account page stops working.
- `/privacy`: what we store (alias, device id hash, study activity, squad
  membership, uploaded papers, and for a login what Google sends, the course and the phone number if
  given), what we never ask, how to delete. `DELETE /api/me` deletes everything for the device or the
  account, the Supabase login first: if that fails, nothing is deleted.
  The page lists only what the app stores today: add a line when a phase stores more.
  Also: "déjà q is a student project, not affiliated with MSU Baroda. Papers are
  shared by students for revision."

## 5. Unlocks

A device unlocks one locked subject per completed unlock.

**Invite path:** every device has an invite link `/i/<code>`. An invite counts only when:
- a different device opens it,
- that device is new (created after opening the link: the server creates it when
  `/i/<code>` opens, so a browser that already has a session is never new),
- it sets an alias, opens a radar and rates at least 3 practice questions
  (incognito windows look like new devices, so real activity is required),
- the network limit is not hit: at most 3 counted invites per day from the same
  /24 IP prefix, or /56 for IPv6 (stored only as a salted hash, deleted after 7 days).
  The salt is a random file in DATA_DIR, outside the database and its backups. An
  invite over the limit isn't lost: it counts when the friend practises on another day.

Two counted invites = one unlock. Max 3 unlocks via invites per device.
Same-device and repeat devices are ignored. The student picks which subject to open,
and only one that has papers: an unlock can't be spent on an empty subject, it waits.
A friend who deletes their data takes their invite with them.

**Contribute path:** upload a paper from 2022 or earlier (any of the 6 subjects).
The AI reads the year and subject from the header and the upload goes to the
admin review queue. Approved = one unlock, plus the LEGEND stamp. Rejected =
nothing, with a friendly message. Approved papers join the subject's data: the file
stays in `DATA_DIR/uploads` (download it from `/admin`) and goes through the offline
tools in `scripts/` like every other paper. At most 3 papers waiting per device, and the
same file is taken once. An unlock earned by an invite is spent before one from a paper.

`/subjects` lists the locked subjects in one row with a **declassify** button that opens `/unlock`.

## 6. Feature details

### Radar (`/s/:code`)
Tabs: radar · repeat offenders · mock paper · practice.
Heatmap: stamped ink squares, opacity by marks (5 levels), dashed empty cell for 0.
Year headers are small round postmarks. Marks column on the right.
"Clock it" lime sticker under the heatmap. Repeat offender slips carry one
passport-style stamp per year.

### Wrapped (`/s/:code/wrapped`)
Five slides, tap or swipe to advance, progress bars at top:
1. main character topic (huge stamped word)
2. repeat offender alert ("living rent free since 2024")
3. marks split ("it's giving theory: 58%")
4. side quests (never asked, still in syllabus: don't skip)
5. receipt + "share" + "lock in"
Each slide has a share button (renders a 1080×1920 PNG via html-to-image,
Web Share API with files, download fallback).
Share cards do not use the live SVG ink filter or remote fonts (they often fail
to render in canvas, especially on iPhone Safari): they use a pre-made ink-texture
PNG and fonts inlined as data. Tested on iPhone Safari and Android Chrome.

### Receipt (`/s/:code/receipt`)
Thermal receipt layout, zigzag edges, barcode, CLOCKED stamp.
The share card always shows the big wordmark and the app URL.

### Mock paper (`/s/:code/mock`)
- Default 60 marks, 2 hours; options 40/60/80.
- Copies the real paper's structure: same sections, "attempt any k of n" sets and
  OR pairs as the latest paper of that subject.
- Selection: fill ~60% of marks from PYQs, weighted by marks share (repeat
  offenders first), ~25% from the AI pool, and at least one side-quest topic.
  Uploads are included when the user has uploaded papers for this subject.
- Each question shows its source: "PYQ · '24 '25", "AI-written · PYQ style",
  "your upload · '22", "side quest · never asked".
- Header disclaimer: "Built from past patterns for practice. Not a prediction."
- "lock in" starts the timer (counts as focus time). Self-mark at the end:
  enter marks per question → score → aura. The server notes the start, and a paper
  finished in under 10 minutes brings no aura and no stamp. The first score counts.
- Shuffle button. Print/PDF via a print stylesheet.
- Built by `shared/mock.ts` from a seed, so the same seed always gives the same
  paper. The real paper is 70 marks: slots are dropped or repeated to reach
  40/60/80, and at most nudged by a mark, so the total is always exact. Questions
  only go in slots worth the marks they really carried (tested on 600 DS mocks).
  Unreadable ([?]) questions are left out.
- The paper, clock and marks of the current attempt stay in this browser
  (localStorage), so a reload doesn't lose them. In a choice, only the best answer counts.

### Practice (`/s/:code/practice`)
One question card at a time. "Show key points" reveals the revision bullet
points. Self-rate: nailed it / kinda / cooked. Every question (and every AI-written
question or key point) has a **flag this** button: wrong text, wrong topic, wrong
key point, not in syllabus. Reports go to the admin queue. Coverage meter = syllabus topics
practised at least once / all syllabus topics. "cooked" questions come back sooner.

Queue (`shared/practice.ts`): cooked comes back in 10 minutes, kinda tomorrow (IST),
nailed it after 3, 7, 14, then 30 days. Due cards come first, then unseen ones in an
order that gives every topic one card before any topic gets two. A repeat offender is
one card. The rating buttons appear after the key points are shown.

### Upload (`/upload`)
Choose subject + year, upload. Server validates, stores, calls AI extraction
(same schema plus a 0–1 `confidence` per topic match), shows a personal radar.
Matches under 0.7, or where the top two topics are within 0.1, show
"which topic is this?", one question at a time with back, skip and next, and the student picks. The student's choice
always wins, and any other topic can be changed too. Accuracy is measured with
`npm run eval` on a hand-labelled set (see BUILD-PROMPTS Phase 5) and reported honestly
in the submission. Personal uploads stay private to that device.

- Two AI calls: one reads what is printed, one sorts the questions into the syllabus
  list. The marks must add up to the paper's maximum (one retry), or the reading is thrown
  away. Only for open subjects that have a topic list (DS for now).
- The personal radar = our papers + this one, its year in another colour, and how many of
  its marks are on topics the other papers asked. A paper we already have isn't counted twice.
- Mocks take questions from uploads once their topic is sure.
- Files: a photo is redrawn on the device first (drops its location). A paper for your radar
  is deleted from disk as soon as it is read. A contributed one is kept until it's
  reviewed, then only if approved.
- The app names the AI service and asks for question papers only.

- **Scan done.** A paper sent to a student's own subject is watched wherever they go: when it's read a window
  says so, with the questions that still need a topic, or why it failed. It waits while a form, a running mock,
  a break or another window is open. For this the browser keeps two random codes per paper (`dq-reading`)
  until the window has been seen.
- The paper's page shows one page picture at a time, no taller than the screen, next to the question to sort (PC) or
  under it (phone). "look closer" shows it full screen. All topics open in one window with a search.
- **Back and next** (`src/components/steps/`): an inner page has "back to …" at its top, always to the page above it, and each
  subject tab ends with the one before and the one after it.

### Review desk (`/admin`)
Not linked anywhere. The admin token is typed in and lives only in that page's memory.
Shows waiting papers with what the AI read from the heading (flagged when it doesn't
match), download, approve, reject, AI calls used today, and the database backup. Also
the open reports: close one, or take a reported alias away (its owner picks a new one).

### Focus timer (`/focus`)
Start from any subject screen or the squad. Counts only while the tab is visible
(`visibilitychange`).

**Phone-down mode** (for studying from a book with the phone face-down):
a full-black OLED screen with only the split-flap clock, alias and subject.
It uses the Screen Wake Lock API so the screen stays on and the app keeps
counting. Brightness-friendly: black background, dim grey digits, slow 1/min
digit flip. Tap twice to exit. If the wake lock is refused (low battery, iOS
version), show: "keep this screen open: locking your phone pauses the timer".
Squad board shows these members as "in flight · phone down". The client sends a heartbeat every 30 s; the server credits
at most 1 focus minute per 60 s window per device, capped at 300 min per day.
The heartbeat carries the time the timer was on screen (`activeMs`); the server takes the
least of that, the real time since the last beat, and 90 s. A started mock paper runs the
timer too. A break needs 45 focus minutes since the last one and lasts 15 minutes; it counts
for TOUCH GRASS when the student ends it themselves in time (60 s of slack).

### Squad (`/squad`)
- Create a squad (name 3–24 chars) or join via `/squad/join/<code>`. Max 12 members.
  One squad per student, and both need an alias first.
- Live board: poll `GET /api/squads/:id/live` every 15 s (no WebSockets on Embarko).
  Status from the last heartbeat:
  - in flight: focusing, heartbeat < 90 s old
  - boarding: started < 2 min ago
  - delayed · break: in a break
  - landed: no heartbeat for 90 s today
- Split-flap clock: total squad focus time today.
- Top flyers: ranked by **lifetime aura** (never resets). A "this week" tab ranks
  by aura gained since Monday 00:00 IST, so someone who joins late can still win.
  Both views are computed from the events table; nothing is ever deleted or reset.
  Also titles: most solved, most improved, longest streak.
- Leave squad any time. Squad data is never public. When the creator leaves, the member
  who has been there longest runs it; an empty squad is deleted.
- The squad creator can remove a member (which also changes the join code) and rotate the
  join code. Any member can report an alias. Members are told apart by a `ref` made for that
  squad, so device ids never leave the server.

### Time and dates
All times are stored as UTC epoch milliseconds. Every "day" and "week" (streaks,
daily caps, the "this week" tab) goes through one helper, `istDay()` / `istWeekStart()`,
using a fixed +05:30 offset. A test runs the helpers with the process time zone set
to America/New_York to prove dates don't shift.

### Aura (lifetime points, never reset)
Aura is a student's lifetime score for real study work. It is shown everywhere a
student sees themselves: the header chip on the PC home, the passport data page (with tier),
the squad board and share cards. It only ever goes up. Farming is the point:
the more you practise, the more you earn.

| Action | Aura |
|---|---|
| focus minute (normal or phone-down) | 1 (max 300/day, against bots and forgotten timers) |
| practice question rated (new, or due again) | 5 |
| practice question rated "nailed it" on its second try | +5 bonus |
| mock paper finished | 40 + score % / 2 |
| stamp earned | 100 |
| invite counted | 25 |
| daily streak bonus (≥ 25 focus min today) | 10 × streak day, max 100 |

Caps exist only against cheating, never against honest farming: practice,
mocks and stamps are uncapped (practice is limited only by the questions available).
Practice rated and invites counted before Phase 6 were credited by migration 005.

**Tiers** (lifetime aura), shown on the passport and next to the alias:

| Aura | Tier |
|---|---|
| 0 | NPC |
| 500 | side character |
| 1,500 | plot armor |
| 4,000 | final boss |
| 10,000 | aura god |

Reaching a tier plays a stamp animation and offers a share card
("chai_and_code just hit FINAL BOSS"). Every aura gain shows a small "+N aura"
sticker pop (off with prefers-reduced-motion).

All aura comes from an append-only `events` table, so totals can always be
recomputed and audited; lifetime aura = sum of all events for the device.

### Passport stamps (badges)
| Stamp | Rule |
|---|---|
| LOCKED IN | 7-day streak (≥ 25 focus min/day, IST days) |
| LORE KEEPER | practised every repeat offender of one subject |
| NOT COOKED | ≥ 75% on a mock paper |
| SIDE QUEST HERO | practised every side-quest topic of one subject |
| LEGEND | contributed pre-2023 paper approved |
| TOUCH GRASS | 5 breaks taken and ended on time |
| MAIN CHARACTER | #1 aura in a squad (≥ 3 members) for a finished week |

Stamps show the date earned. Passport number = `DJQ-` + 4 digits from the device id.
"Valid until: FINALS".

### Break (`/break`)
Unlocks after 45 focus minutes since the last break. 15-minute hard stop:
the game freezes and shows "break's over, lock back in". Ending on time counts
toward TOUCH GRASS. Paper Toss: drag/flick, random ceiling-fan wind each throw,
streak + best score (stored locally only).
The server says how old a running break is (`elapsedMs`), so starting it again in another tab
doesn't restart the clock. Without a pointer, left and right arrows aim and space throws.

## 7. Data model (SQLite)

Profiles, colleges, and the subjects and papers students add live in Supabase Postgres instead: `supabase/migrations/`.

```sql
CREATE TABLE devices (
  id TEXT PRIMARY KEY,              -- random 16-byte hex
  session_hash TEXT NOT NULL UNIQUE,
  alias TEXT,                       -- as typed, shown to users
  alias_key TEXT UNIQUE,            -- lower(alias): case-insensitive uniqueness, portable SQL
  uses_real_name INTEGER NOT NULL DEFAULT 0,
  invite_code TEXT NOT NULL UNIQUE,
  invited_by TEXT REFERENCES devices(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  account_id TEXT                   -- Supabase user id, unique, null when anonymous (006_accounts)
);
CREATE TABLE account_sessions (     -- one row per logged-in browser (006_accounts)
  session_hash TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE TABLE unlocks (
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  subject TEXT NOT NULL, via TEXT NOT NULL CHECK (via IN ('invite','contribution')),
  created_at INTEGER NOT NULL, PRIMARY KEY (device_id, subject)
);
CREATE TABLE invite_credits (
  inviter_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  invitee_id TEXT NOT NULL UNIQUE REFERENCES devices(id) ON DELETE CASCADE,
  counted_at INTEGER,
  radar_opened_at INTEGER             -- one of the three steps (migration 003)
);
CREATE TABLE squads (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, join_code TEXT NOT NULL UNIQUE,
  created_by TEXT REFERENCES devices(id) ON DELETE SET NULL, created_at INTEGER NOT NULL,
  settled_week INTEGER NOT NULL DEFAULT 0  -- weeks before it have their MAIN CHARACTER (005)
);
CREATE TABLE squad_members (
  squad_id TEXT NOT NULL REFERENCES squads(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL, PRIMARY KEY (squad_id, device_id)
);
CREATE TABLE sessions_focus (
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  subject TEXT, kind TEXT NOT NULL CHECK (kind IN ('focus','break')),
  started_at INTEGER NOT NULL, last_beat_at INTEGER NOT NULL, ended_at INTEGER,
  phone_down INTEGER NOT NULL DEFAULT 0,   -- added by 005_focus_squads, like the next two
  counted_ms INTEGER NOT NULL DEFAULT 0,   -- time with the timer on screen
  minutes INTEGER NOT NULL DEFAULT 0       -- whole minutes of it already handled
);
CREATE TABLE mock_runs (                   -- 005_focus_squads
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  subject TEXT NOT NULL, started_at INTEGER NOT NULL, finished_at INTEGER, percent INTEGER
);
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  type TEXT NOT NULL,   -- focus_minute | practice | mock | stamp | invite
  subject TEXT, value INTEGER NOT NULL DEFAULT 0, meta TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX events_device_time ON events(device_id, created_at);
CREATE TABLE practice_state (
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL, rating TEXT NOT NULL, due_at INTEGER NOT NULL,
  tries INTEGER NOT NULL DEFAULT 1,   -- times rated (migration 002)
  streak INTEGER NOT NULL DEFAULT 0,  -- "nailed it" in a row (migration 002)
  PRIMARY KEY (device_id, question_id)
);
CREATE TABLE stamps (
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  stamp TEXT NOT NULL, earned_at INTEGER NOT NULL, PRIMARY KEY (device_id, stamp)
);
CREATE TABLE uploads (
  id TEXT PRIMARY KEY, device_id TEXT REFERENCES devices(id) ON DELETE SET NULL,
  subject TEXT NOT NULL, year INTEGER, file_path TEXT NOT NULL, mime TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('personal','contribution')),
  status TEXT NOT NULL CHECK (status IN ('processing','ready','pending_review','approved','rejected','failed')),
  extracted_json TEXT, created_at INTEGER NOT NULL,
  file_hash TEXT, problem TEXT, decided_at INTEGER      -- added by 004_uploads
);
CREATE TABLE ai_usage (day TEXT PRIMARY KEY, calls INTEGER NOT NULL);  -- 004_uploads
CREATE TABLE reports (
  id TEXT PRIMARY KEY, device_id TEXT REFERENCES devices(id) ON DELETE SET NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('question','alias')),
  target_id TEXT NOT NULL, reason TEXT NOT NULL, note TEXT,
  status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL
);
CREATE TABLE invite_ip_limits (
  ip_prefix_hash TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL,
  PRIMARY KEY (ip_prefix_hash, day)
);
```

Connection settings are applied in `server/lib/db/` on every connection, not in
migrations: `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`.
The server writes `alias_key = alias.toLowerCase()` whenever it writes `alias`.

## 8. API (all under `/api`, JSON, session cookie)

| Method | Path | Notes |
|---|---|---|
| POST | /session | create or refresh the device session |
| GET | /me | alias, invites, unlocks, invite code, aura (lifetime and this week), focus today, streak, stamps and progress, passport number |
| PUT | /me/alias | { alias, usesRealName } |
| DELETE | /me | delete everything for this device, or for the whole account when logged in |
| POST | /auth/google | { next } → the Google login address. No session needed |
| GET | /auth/callback | where Google sends the browser back; logs in and redirects |
| POST | /auth/logout | logs out this browser only (409 when anonymous) |
| GET | /account | logged in or not, the profile, and whether to ask the semester again |
| PUT | /account | save the profile (logged in only) |
| GET | /colleges?q= | search, at most 8 results (logged in only) |
| POST | /colleges | { name, city, universityId }: add a missing one, checked on /admin (logged in only) |
| GET | /subjects | list + locked state, alias and lifetime aura for this device, and whether accounts are on |
| GET | /subjects/:code | subject JSON (403 if locked) |
| PUT | /subjects/:code/mine | { mine }: put one of our subjects on your list, or take it off |
| POST | /invites/claim | { code }, called when `/i/:code` opens; creates the session of a new device |
| POST | /unlocks | { subject }: spend an earned unlock on a locked subject that has papers |
| POST | /focus/start | { subject?, kind, phoneDown? }. A subject the student added works too; their squad never sees which one |
| POST | /focus/beat | { sessionId, activeMs }, max once per 25 s |
| POST | /focus/end | { sessionId } |
| GET | /practice/:code | this device's ratings and due times for a subject |
| POST | /practice/rate | { questionId, rating: cooked / kinda / nailed } |
| POST | /mock/start | { subject } → id |
| POST | /mock/finish | { mockId, marksObtained, marksTotal } |
| GET | /squad | the squad this device is in, if any |
| POST | /upload | multipart: file, subject, year, purpose |
| GET | /uploads | this device's papers, and whether the AI reader is on |
| GET | /uploads/:id | status + personal radar data (owner only) |
| PUT | /uploads/:id/topic | { questionId, topic }: the student's pick |
| DELETE | /uploads/:id | not for approved papers |
| POST | /squads | { name } |
| POST | /squads/join | { code } |
| GET | /squads/:id/live | members' status, today's total, week board (members only) |
| DELETE | /squads/:id/members/me | leave |
| DELETE | /squads/:id/members/:ref | creator only: remove a member |
| POST | /squads/:id/rotate-code | creator only |
| POST | /reports | { targetType, targetId, reason, note? } |
| GET | /admin/backup | download a consistent copy of the database (admin token) |
| GET | /admin/backup/files | the uploaded files: name and size (admin token) |
| GET | /admin/backup/files/:id | one uploaded file as it is on disk (admin token) |
| GET | /admin/queue | header `x-admin-token` |
| GET | /admin/uploads/:id/file | download a contributed paper |
| POST | /admin/uploads/:id | { decision: approve or reject } |
| POST | /admin/reports/:id | { decision: dismiss or reset-alias } |
| GET | /admin/colleges | colleges students added, waiting for review |
| POST | /admin/colleges/:id | { sameAs }: list it, or move its students to a listed one |

## 9. Routes (client)

`/` home · `/subjects` your subjects and ours · `/start` alias onboarding · `/account` login and profile · `/s/:code` radar ·
`/s/:code/wrapped` · `/s/:code/receipt` · `/s/:code/mock` · `/s/:code/practice` ·
`/upload` · `/upload/:id` · `/admin` · `/unlock` · `/i/:code` invite landing · `/squad` ·
`/squad/join/:code` · `/focus` · `/passport` · `/passport/stamps` · `/break` · `/privacy` · `/judge` (+ `/upload`, `/squad`, `/passport`, `/stamps`)

## 10. Demo-readiness (judges open the link on a phone)
- No login wall. First screen is Home with the wordmark, "add my papers" and "no papers on you? try an example",
  which opens the Data Structures radar.
  The alias step can be skipped ("roll one for me").
- `/judge` ("judging?" on a first visit): a seven-stop tour with a bar on top, then how it is built. The radar,
  repeats, Wrapped and mock are the live app. The upload is a replay of a paper we have (no file, no AI call), and
  squad and passport show made-up people marked "sample data" (`src/pages/judge/sample.ts`), never sent to the server.
  Anybody can open it, so it gives no access that other visitors don't have.
- DS, OOPJ and AM3 are fully usable without inviting anyone.
- Works offline after first load for the open subjects (radar, repeat offenders, mock,
  Wrapped, receipt; practice needs the server): a service worker caches
  the app shell, self-hosted fonts and subject JSON. Proven by a test that loads
  the app, shuts the server down, goes offline and reloads. If that test isn't
  passing by Phase 8, remove every "works offline" claim.
- No backups on Embarko: `npm run backup` daily during judging (database and uploaded files, docs/BACKUPS.md).
- Lighthouse mobile: Performance ≥ 85, Accessibility ≥ 95.
