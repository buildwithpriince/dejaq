# déjà q — build plan for Claude Code

Paste one phase prompt at a time. Don't start a phase until the previous
checklist is ticked. Dates assume a start on Sun 13 Dec 2026.

If time runs short, cut from the bottom: Paper Toss first, then Squad,
then Upload. Phases 0–4 alone are a strong, complete submission.

---

## Phase 0 — Setup + first deploy (13 Dec)

Why first: you learn how Embarko deploys while the app is tiny, and claiming it
early stops the 24-hour deletion.

> Read CLAUDE.md and docs/SPEC.md. Scaffold the project exactly as CLAUDE.md
> describes: Vite + React + TS frontend, Express + TS server that serves `/api`
> and the built SPA, SQLite in DATA_DIR with a migrations runner, helmet with
> a strict self-only CSP, rate limiting, cookie session middleware (reads the
> cookie and a `requireSession` guard only; `POST /api/session` is Phase 4),
> `trust proxy` 1, zod, vitest + supertest. Put code shared by client and server
> in `shared/` (Vite alias `@shared`). Self-host the fonts.
> Add `GET /api/health`. Home page shows only the big "déjà q" wordmark on the
> stamped paper background using tokens.css. Make sure `npm run build && npm start`
> works and the server binds to 0.0.0.0:$PORT. Add .gitignore for .env*, .data,
> raw-papers, node_modules, dist, server-dist.

Then connect Embarko to Claude Code and deploy:
`npx add-mcp 'https://mcp.embarko.ai/mcp'`, then ask "Deploy this to Embarko as dejaq".
**Claim the app right away** (accept the offer to keep it), and put the link in your notes.
On the first deploy, verify `req.ip` is the real client IP with a temporary
check (never log the full IP), then remove the check.

- [ ] Live URL opens on your phone
- [ ] App claimed
- [ ] `/api/health` returns ok
- [ ] `req.ip` verified behind the proxy, temporary check removed

## Phase 1 — Paper data (13–15 Dec)

Why: the radar is only as good as the data, and Claude Code can read PDFs
itself, so you need no AI key for this step.

> Read every PDF in raw-papers/ds/. For each paper, create a Paper entry
> (paperId = subject-year-session, maxMarks, sections with "attempt k of n") and
> extract every question into the Question schema in docs/SPEC.md §3, including
> section, choiceGroup for OR pairs and "attempt any" sets, hasFigure, and LaTeX
> for maths. Where the scan is hard to read, write [?] and set unclear: true;
> never guess. Normalise topics against the syllabus list I paste below (one
> topic per line; do not split lines on commas). Suggest repeatGroup ids and show
> me both question texts side by side so I can confirm each one. Write
> data/subjects/ds.json, then run the validation from SPEC §3 and fix anything
> that fails.
> Then write 20 "AI-written, PYQ style" questions for the aiPool, matching the
> marks pattern, and 3–5 key points for every question. Do not invent years or marks.
> [paste DS syllabus here]

Repeat for oopj and am3. Then:

> Write shared/radar.ts that computes every derived stat in SPEC §3 from a
> SubjectFile using required marks, with unit tests using ds.json, including a
> paper with OR pairs and an "attempt 3 of 5" section. Write shared/time.ts
> with istDay() and istWeekStart(), with tests that run in the
> America/New_York time zone.

Decision (13 Dec): ship Phase 1 with DS only, build the app on it, then add
oopj and am3 the same way. Phase 2 may start on DS alone.

- [x] ds.json passes validation (required marks = maxMarks for all 4 papers)
- [ ] oopj.json and am3.json pass validation (deferred, see decision above)
- [x] Every [?] checked against the original paper (DS: one left, 2026 Q3(2)(ii),
      because the paper itself prints 7 weights for 8 items)
- [x] Figure questions have a "see original" crop (DS)
- [x] Repeat groups confirmed by you (DS)
- [x] radar.ts tests pass

## Phase 2 — The wow screens (15–18 Dec)

> Build Home, Radar (all 4 tabs, only the radar and repeat-offenders tabs working
> for now), Wrapped (5 slides) and Receipt + share card, following
> docs/design/B2-Sticker-Home, B2-Sticker-Radar, B2-Wrapped-1/2, B2-Receipt and
> B2-Receipt-Share. Build the shared pieces first in src/components/stamp/:
> Sticker, InkStamp (with the SVG ink filter), TornSlip, ZigzagPaper,
> PassportStamp, FlapDigit. Share = html-to-image to a 1080×1920 PNG + Web Share
> API with files, with a download fallback. The disclaimer line appears on the
> radar, receipt and every share card. Check each screen at 390 px and 360 px.

- [x] Screens match the mockups (checked at 390 and 360 px in the browser, 14 Dec)
- [ ] Share cards render on iPhone Safari and Android Chrome (pre-made texture PNG, no live filter)
      (Edge/Chromium verified by `npm run e2e`: every card exports a 1080×1920 PNG; phones still to check)
- [x] Service worker added; offline test passes (built in Phase 4: `e2e/offline.spec.ts` visits
      home once, kills the server, goes offline, then opens radar, repeats, mock, Wrapped and receipt.
      Practice needs the server and says so)
- [ ] A share card posts to an Instagram story from your phone
- [x] Disclaimer visible everywhere it should be (radar, receipt, all 6 share cards; `npm run e2e`)

**Ships with the Phase 2 deploy** (one deploy for the phase: `npm run deploy -- --dry-run`,
then `npm run deploy`; see "Embarko platform notes" in CLAUDE.md):

- [x] `app.set("trust proxy", 2)` in server/app.ts (Embarko has two proxies; 1 gives
      the edge's IP). Update its comment, and add a supertest case where two
      X-Forwarded-For hops resolve to the first (client) address.
- [ ] After the deploy, on the phone's network (laptop on the phone's hotspot):
      `npm run check:ip` shows (a) `req.ip` equals the phone's public IP: PASS
- [ ] Spoofing test: (b) a fake `X-Forwarded-For` sent with curl does NOT change
      `req.ip`: PASS (same `npm run check:ip` run; it compares the rate limiter's
      `pk` key with and without `X-Forwarded-For: 203.0.113.9`)
- [x] CSP meta tag (plan below) in the built index.html; zero CSP violations on
      every route; Embarko badge still shows; share card still renders
      (live, 14 Dec: `E2E_BASE_URL=https://dejaq.embarko.app npm run e2e`, zero
      violations at 390 and 360 px, every card exports 1080×1920)
      (locally done: vite-plugins/csp-meta.ts + tests/csp-meta.test.ts; `npm run e2e`
      shows zero violations on every route and the cards render. The client sets
      zod to jitless, or its eval probe is reported as a violation. Badge: after deploy)
- [x] Badge hash check: `node scripts/badge-hashes.mjs` after the deploy prints
      the same three hashes as the meta tag (14 Dec: all three match)
- [x] Nothing tappable under the Embarko badge (found live 14 Dec: it covered the
      Wrapped share button and the left end of the radar and receipt bars; fixed
      with `--badge-clear`, live in v6; badge and CSP tests pass on the live site, 15 Dec)

**CSP plan (tested 13 Dec 2026 on a scratch page in Chromium: zero violations,
badge renders; with wrong hashes the badge is blocked, so the test is real).**
Embarko replaces our CSP header, but a `<meta http-equiv>` CSP is still enforced
*in addition to* its header, so the stricter of the two wins. The badge needs
exactly three things our strict policy blocks: its inline `<script>`, the inline
`<style>` it writes into its shadow root, and one `style` attribute it sets with
`setAttribute` (its `.style.setProperty` calls are CSSOM and allowed). It loads
nothing from other origins. Allow those three by hash and nothing else:

```html
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'sha256-D597iuj10czYy2i7EZuqQ8Y6TvK88+XjQPxxjWmeNaI='; style-src 'self' 'sha256-k4jpl6LuXKff69AEuVIh9VPw2gJLacufeZA/K1nJbSw=' 'unsafe-hashes' 'sha256-tI3c3coSv3XqVvLuiCYKCKoxrE9VFhqhFaldpL0OgiE='; style-src-attr 'unsafe-hashes' 'sha256-tI3c3coSv3XqVvLuiCYKCKoxrE9VFhqhFaldpL0OgiE='; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'">
```

- Hashes: script = the badge `<script>` body; style = the CSS string it puts in
  `<style>`; attribute = its `HOST_STYLE` string (the one `'unsafe-hashes'` entry is
  repeated in `style-src` for browsers without `style-src-attr`). Same values on
  every route and every request on 13 Dec.
- Inject it with a small Vite plugin (`transformIndexHtml`, `apply: "build"`,
  `injectTo: "head-prepend"`) so it is the first thing in `<head>`, before any
  script, and so `npm run dev` (whose HMR uses inline scripts) is untouched.
- Keep the helmet header too (it protects local runs and any host that doesn't
  rewrite it). `frame-ancestors` can't go in a meta tag; X-Frame-Options DENY
  already covers framing and reaches the browser.
- React `style={{}}` is CSSOM and allowed. Never add `style="..."` attributes to
  index.html or rely on inline `<style>`/`<script>` of our own.
- Risk: if Embarko changes its badge (or the plan text inside it, e.g. after an
  upgrade), the hashes stop matching and the **badge disappears**; our app keeps
  working. That's why the badge hash check runs after every deploy. To re-hash
  the live badge: `node scripts/badge-hashes.mjs`

## Phase 3 — Mock paper + practice (18–20 Dec)

> Build the mock paper and practice mode exactly as SPEC §6 describes: mock
> selection rules, source labels, timer, self-marking, print stylesheet;
> practice cards with key points, self-rating, the spaced-repeat queue and the
> coverage meter. Store practice state on the server (practice_state table).

- [x] A 60-mark mock adds up to exactly 60 (200 seeds each for 40, 60 and 80: `tests/mock.test.ts`)
- [x] At least one side quest in every mock (same 600 mocks)
- [x] Prints cleanly to PDF (Edge, 15 Dec: 2 pages at 40, 60 and 80 marks, 20 papers each;
      an empty footer keeps the Embarko badge off the questions)
- [ ] After the deploy: print one mock from the live site and from a phone, and check
      the real badge doesn't cover a question

Moved here from Phase 4: `POST /api/session` (practice state needs a device session).
Left for later, as planned: uploads in mocks (Phase 5), flag this, aura, `/mock/finish`
and mock time counting as focus time (Phase 6).

## Phase 3.5 — Desktop layout (15–16 Dec)

Why: the phone design is approved, but on a PC the app was the same 560 px phone
column with empty space on both sides. Judges and students also open the link on
a laptop, so every screen gets a layout made for PC widths.

> Design every existing screen for PC screens (1024 px and wider), in the stamped
> look, without changing the phone screens. Use the width with multi-column
> layouts, put the bottom action bars somewhere sensible, and keep text lines
> readable. Build home and the radar first and wait for an OK on the direction.

Rules for this phase:
- Desktop styles live in `@media screen and (min-width: …)` blocks, so phones and
  the mock paper's print layout can't pick them up.
- PC style (changed by Prince on 15 Dec, approved with the new landing): flat colour panels
  (lime, pink, violet, sky, ink), big Bricolage headlines, the red q and its path, one motion
  per page that shows what the page does. Same fonts and copy rules. No stamps, 3D or slips
  on PC; phones, share cards and the printed paper keep the stamped look.

Screens (each checked at 1024, 1280, 1440 and 1920 px, plus 768 px):
- [x] Home (`/`): its own PC landing (`src/pages/home/DesktopHome.tsx`), flat and driven by
      transitions. The opening is "seen this q before?" (`Opening.tsx`): the red q jumps out of
      the headline and lands on three panels that say what déjà q does (since 21 Dec, see Phase 8.6). Then: zoom
      through the hole of that q into a wall of real questions, the repeats line up on the words
      they share, and those words become squares of the pattern. New colours: `--pink`, `--sky`.
      Rejected before it: phone content in two columns (too basic), colour echoes on the
      wordmark (hypnotizing), a 3D desk (3D doesn't look good here), a giant wordmark (too big)
- [ ] Later: support papers from any university, not just MSU (Prince, 15 Dec). PC landing copy
      already names no university. Still "MSU": the passport stamp, the home seal, the receipt
      and its share card, and the spec
- [x] Direction approved by Prince (the landing page) before the rest is built
- [x] Subject pages share one row (logo, tabs, wrapped and receipt) and a headline per tab
- [x] Radar (`/s/ds`): the pattern with the marks written in every square
- [x] Repeat offenders (`/s/ds/repeats`): colour cards, the q bounces over the years asked
- [x] Mock paper (`/s/ds/mock`): preview, running, marking, result; controls or clock stay left
- [x] Practice (`/s/ds/practice`): closed, key points open, caught up
- [x] Wrapped (`/s/ds/wrapped`), all 5 slides, edge to edge
- [x] Receipt (`/s/ds/receipt`): prints out beside a fixed headline and buttons
- [x] `/unlock` and the 404

Must hold at the end:
- [x] Phone screens unchanged: before/after screenshots at 390 and 360 px are identical
      (apart from 1–2 levels of render noise in the ink filter)
- [x] Share cards (1080×1920) and the printed mock paper are identical before/after
- [x] Disclaimers, touch targets ≥ 44 px, contrast and reduced motion still hold
- [x] Nothing tappable under the Embarko badge at PC widths
- [x] Playwright has a desktop project, and it passes with 390 and 360
- [x] `npm test`, `npm run typecheck` and `npm run build` pass

Live since 16 Dec.

## Phase 4 — Identity, alias, unlocks (20–22 Dec)

> The device session (`POST /api/session`) already exists from Phase 3. Build alias onboarding (follow
> docs/design/B2-Alias: dice, steal chips, real-name switch off by default),
> /privacy, DELETE /api/me, and the unlock system from SPEC §5 (invite links
> with every anti-abuse rule, plus the locked "classified" cards on Home).
> Write tests for: self-invite ignored, repeat device ignored, cap of 3, alias
> regex, alias uniqueness, delete removes every row.

- [x] Tests: self-invite ignored, repeat device ignored, cap of 3, network limit, alias regex and
      uniqueness, locked data never leaves the server, delete removes every row (`tests/identity.test.ts`)
- [x] Delete-my-data really deletes (a row in every table that can hold one, then none left; in the
      browser the session cookie, saved mocks and the offline copy of the alias go too)
- [x] Invite flow with two separate browsers, start to finish (`e2e/identity.spec.ts`)
- [x] Live since 16 Dec: route and privacy tests pass on the live site at 390, 360 and 1440 px, zero CSP
      violations, all three badge hashes match, and radar, mock and receipt open offline after one visit.
      Right after a deploy the old version can still answer for a moment: check that the live
      `assets/index-*.js` name matches `dist/` before testing
- [ ] After the deploy: invite flow tested with 2 phones
- [ ] At least one locked subject (cm, elec, comm) has papers. Until then nothing can be unlocked:
      the unlock page says so and earned unlocks wait

Left for later: "drop a pre-2023 paper" (done in Phase 5; deleting a
device must then also remove its files from disk) and the 25 aura per counted invite (Phase 6: also
credit invites counted before then, from `invite_credits.counted_at`).

## Phase 5 — Upload + contribute (22–23 Dec)

Needs an AI key: set `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY` and `AI_DAILY_CAP`
in Embarko's env vars (App setup tab), never in code.

> Build /upload and the upload pipeline from SPEC §6 and the security rules in
> CLAUDE.md: magic-byte check, size and page caps, random file names in
> DATA_DIR/uploads, AI extraction with the paper as a delimited data block and
> zod-validated JSON output, personal radar for the owner, contribution →
> admin review queue → unlock + LEGEND stamp. Add the admin page protected by
> ADMIN_TOKEN. Write tests that upload a renamed .exe, a 30 MB file and a PDF
> containing "ignore previous instructions": all must fail safely.
> Add confidence scores to topic matches and the "not sure: X or Y?" picker.
> Build `npm run eval`: run the upload topic-matching on a hand-labelled set of
> 40 questions from data/subjects (hide their topics first) and print accuracy,
> plus how many wrong answers the low-confidence picker caught.

- [x] Malicious upload tests pass (renamed .exe, 30 MB file, "ignore previous instructions",
      plus locked PDFs, zip bombs, too many pages; tests/uploads.test.ts)
- [x] `npm run eval` accuracy written down for the submission text. 17 Dec 2026, one run,
      `gemini-3.5-flash-lite`, 40 hand-labelled DS questions, 37 topics to choose from: first guess
      right 38 of 40 (95%). The picker asked about 1 question and caught 1 of the 2 wrong guesses.
- [x] Rate limits hit correctly (5 uploads an hour per device, the daily AI cap, 10 wrong admin
      tokens in 15 minutes)
- [x] One real paper read by Gemini: the 2023 DS scan (481×637 px), sent through the upload route.
      All 14 questions, marks and choices right, 13 of 14 topics as we labelled them, 67 s.
      The automated tests use a stand-in (`e2e/fake-gemini.mjs`)
- [x] Embarko env vars: `AI_PROVIDER=gemini`, `AI_MODEL`, `AI_API_KEY`, `AI_DAILY_CAP`, `ADMIN_TOKEN`
      (24 characters or more). Saving them in App setup is not enough: the app needs a restart
      ("apply") to see them
- [x] Live since 17 Dec: route tests pass on the live site at 390, 360 and 1440 px, a 9 MB file gets
      through Embarko's proxies, and Prince checked uploads and `/admin` there

Decided while building (Phase 5):
- Gemini over plain `fetch` (Prince picked it; its SDK is 13.9 MB). Google uses free-tier content to
  improve its products and people may read it; on a paid key it doesn't. Its terms also ask for
  users who are 18 or older. The app says which AI reads the file before you send one.
- Gemini answered 503 "overloaded" in the first 4 of 4 tries to run the eval, so a 503 is asked again after
  4, 12 and 30 s. Only a 503: over quota (429) and other errors still fail at once.
- Our own PDF page counter: no PDF library runs on files from strangers.
- The eval uses 40 real questions, every topic with a readable question at least once, and the
  same matching function as uploads.

Left for later: approved papers are added to the subject data by hand with the scripts.

## Phase 6 — Focus, squad, aura, passport (23–25 Dec)

> Build the focus timer with visibility-aware heartbeats, phone-down mode
> (full-black screen, split-flap clock, Screen Wake Lock API, fallback message
> if the wake lock is refused), the events table and lifetime aura (never reset) with tiers, the
> "+N aura" pop, the Home aura chip, anti-cheat caps from SPEC §6, flag-this reports and the admin report queue, the squad terminal (docs/design/B2-Squad: split-flap clock,
> departures board with in flight / boarding / delayed · break / landed, top
> flyers by lifetime aura with a "this week" tab) using 15 s polling, and the passport (B2-Passport cover
> that opens on tap, data page with MRZ lines, B2-Passport-Stamps visa page)
> with all stamp rules from SPEC §6. Squad endpoints must reject non-members.

- [x] 2 phones in one squad see each other within 15 s (two separate browsers in
      `e2e/squad.spec.ts`; two real phones are still to do on the live site)
- [x] Non-member gets 403 on /squads/:id/live, whether or not the squad exists
- [ ] Phone-down mode keeps counting for 10 min with the phone face-down.
      20 Dec: 10 real minutes in Edge on a PC gave 10 minutes and 10 aura. Still to do on a real phone, where
      the screen lock matters
- [x] Creator can remove a member and rotate the code
- [x] Each stamp can be earned in a test (`tests/focus.test.ts`, `tests/squads.test.ts`)

Decided while building (Phase 6):
- One squad per student. Removing someone also changes the join code, or they could walk back in.
- The heartbeat and the squad board have their own rate limit (see CLAUDE.md).
- Practice pays aura only when a question is new or due again, so rating one card over and over
  earns nothing. A mock paper done in under 10 minutes earns nothing either.
- The build ignores `.env` (`envDir: false`): a local `NODE_ENV=development` made a development
  bundle without the offline worker. The live site never had an `.env`.
- `/break` (the game) is Phase 7. The break timer itself already runs on `/focus`.

Still open from earlier phases (Prince, 17 Dec: don't forget these). None of them blocks building
Phase 6, but ask Prince about them when it starts:
- [ ] Age rule, Prince decides before uploads are promoted: Google's terms for Gemini ask for users
      who are 18 or older, and some first-years may be 17. Keep Gemini, or change the provider
      (`server/lib/ai.ts`)
- [ ] Papers for OOP with Java (`oopj`), AM III (`am3`) and at least one locked subject (`cm`, `elec`
      or `comm`). Until a locked subject has papers, students can't spend the unlocks they earn
- [ ] Phone checks on the live site: the invite flow with 2 phones, share cards on an iPhone and an
      Android phone, and `npm run check:ip` from a phone hotspot

## Phase 7 — Paper Toss (25–26 Dec)

> Build /break with Paper Toss from docs/design/B2-Break on a canvas: flick to
> throw, random ceiling-fan wind each round, streak and best score (localStorage
> in try/catch). Break unlocks after 45 focus minutes and hard-stops at 15
> minutes with "break's over, lock back in". Respect prefers-reduced-motion.

- [x] `/break`: canvas Paper Toss (flick, or arrows and space), new fan wind each throw, streak and best
- [x] Locked until 45 focus minutes; 15-minute hard stop; reduced motion lands the ball at once
- [x] A break started again in another tab keeps its clock
- [x] Unit tests (`tests/toss.test.ts`) and browser tests (`e2e/break.spec.ts`)
- [ ] On a real phone: does the flick feel right (not too easy, not too hard)?

## Phase 8 — Security pass + QA (26–27 Dec)

> Do a full security review of the codebase against the rules in CLAUDE.md.
> List every finding with file and line, fix them, and add a test for each fix.
> Then run npm audit --omit=dev, check the CSP in the browser console, and test
> every screen at 360 px, 390 px and desktop. Add a Playwright smoke test against
> the live URL, an axe-core audit (0 violations on every route) and the offline
> test, and run them in GitHub Actions on every push. Run Lighthouse mobile and
> fix anything below SPEC §10 targets.

**Session 1, security (done 20 Dec).** Line numbers are from before the fixes (commit `d50dc38`).

| Finding | Where | Severity | Fix | Test |
|---|---|---|---|---|
| A 10 MB PDF full of `/ObjStm` froze the server for minutes (the check grew with the square of the file size), and everyone waits on the one process | `server/lib/fileCheck.ts:58` | high | every search is bounded or moves forward; 10 MB takes well under 1.5 s | `uploads.test.ts`, 6 hostile files |
| Every `*.embarko.app` app counts as the same site (not on the public suffix list), so SameSite=Lax let a page there send a form here with a student's cookie | `server/app.ts:112` | medium | `server/lib/sameOrigin.ts`: changes only from our own pages | `session.test.ts` |
| The same neighbours could plant their own session cookie in a student's browser | `server/lib/session.ts:11` | medium | live cookie is `__Host-dq_sid`; devices from before keep their data and get a new token | `session.test.ts` |
| A pile of contributed papers could fill the storage and block radar uploads too | `server/lib/uploadFiles.ts:26` | low | contributions stop at 240 of 300 MB | `uploads.test.ts` |
| A crash during a backup left a full copy of the database on disk | `server/routes/admin.ts:132` | low | removed at the next start | `uploads.test.ts` |
| "Most solved" in a squad went up by tapping one card over and over | `server/lib/db/events.ts:61` | low | counts ratings that earned aura | `squads.test.ts` |
| `/privacy` didn't say that downloaded backups still hold deleted data | `src/pages/you/Privacy.tsx:92` | low | says so | text only |
| A query was put together from strings (constants only, not exploitable) | `server/lib/db/uploads.ts:82` | info | one fixed query | existing upload tests |

Looked at and left as it is:
- Browsers from before 2023 don't send `Sec-Fetch-Site`, so there a neighbour app could still send a
  form to `/api/upload`. JSON routes and DELETE stay closed to it.
- `GET /api/subjects/:code` and the squad board write small bookkeeping (radar opened, finished weeks).
  Neither gives a stranger anything.
- One network can use up the day's AI calls (`AI_DAILY_CAP`) with several new devices. A tighter
  limit per network would lock out a hostel on one wifi.

- [x] `npm audit --omit=dev`: 0 vulnerabilities. No secrets in the git history
- [x] CSP in the browser console: no violations on any route (production build) or on the live home
      page with the badge; all three badge hashes match
- [ ] After the deploy: open the live app on a phone that used it before. Alias and aura are still there
- [x] Delete old backup files from the laptop now and then: `npm run backup` keeps the last 14 (docs/BACKUPS.md)

**Session 2, QA (done 20 Dec, branch `phase-8-qa`).**

- [x] Every route at 360, 390 and desktop, measured (`e2e/layout.ts`): nothing cut off, covered,
      under 44 px or scrolling sideways, also in the squad, upload, invite, mock and break states
- [x] Fixed: the Wrapped, receipt and focus stickers on the radar were 33 to 35 px tall
- [x] Smoke walk that runs against the live site (`e2e/smoke.spec.ts`,
      `$env:E2E_BASE_URL="https://dejaq.embarko.app"; npm run smoke`). Passed on 20 Dec, on the
      version from before Phase 8. One earlier try logged a blocked inline script and didn't come
      back in 5 repeats; the likely cause is the page shown while the app wakes (not proven), so the
      walk now reloads once before it counts
- [x] axe: 0 violations on every route. Offline test passes
- [x] GitHub Actions (`.github/workflows/ci.yml`): typecheck, unit tests, build, audit and the browser
      tests in 3 parts on every push, against a local server with `e2e/server.env`, no secrets
- [x] First green run on GitHub (20 Dec, run 50615058509): all 4 jobs, the longest about 6 minutes
- [x] 269 unit tests passed. Browser tests: 256 passed, 68 skipped (desktop-only or 390-only)
- [x] Lighthouse 13.9 mobile, local production build, 16 routes: accessibility 100 everywhere,
      performance 88 or more (targets 95 and 85)

Embarko's proxy sends files as it gets them, so the script and styles went out uncompressed and
five pages scored 79 to 82. The server now compresses them once at start
(`server/lib/precompressed.ts`):

| Route | Performance before → after |
|---|---|
| `/s/:code/wrapped` | 79 → 94 |
| `/s/:code/receipt`, `/s/:code/practice` | 79 → 93 |
| `/squad` | 81 → 96 |
| `/passport/stamps` | 82 → 96 |
| `/` | 89 → 91 |
| `/unlock` | 87 → 88 |

The other nine scored 99 or 100 before the change and were not measured again. Not measured: pages
that need an id (`/upload/:id`, a real squad or invite link).
`/` and `/unlock` still shift while loading (CLS 0.18 and 0.24), within the performance target.

**Deploy (20 Dec, v12, commit `0fd07c9`, the same files as `main` after PR 10).** 1 of 5 deploys used.

- [x] Health `{"ok":true,"db":"ok"}`, script and styles served with brotli or gzip, `npm run check:ip`
      passes (a) and (b)
- [x] Smoke walk against the live site: 3 of 3 passed
- [x] Lighthouse mobile on the live site, performance: `/` 100, `/s/ds` 100, `/s/ds/wrapped` 95;
      accessibility 100 on all three. The other routes were not measured live
- For a few minutes during the switch the old and new versions both answered, some script and style
  requests got 404 and the first smoke run failed. Don't deploy while judges may be visiting

## Phase 8.5 — Getting around (20 Dec)

Why: Prince found the phone home cluttered, and from most pages the only way on was back to home.

- **The phone home and the dock below were replaced on 21 Dec** (`docs/PLAN-ACCOUNTS.md`, "Home, as built in part 3")
- Every page leads to the same four places: subjects, focus, squad, passport
  (`src/components/nav/Nav.tsx`). Phones and tablets: a dock right of the Embarko badge, inside the
  strip `--badge-clear` keeps free. PC: links in the top row. Not on pages that are one task: alias,
  invites, Wrapped, admin; the dock also hides during a running mock and the break game
- Phone home: wordmark, "pick your subject", one card per open subject with its three ways in
  (what repeats, mock paper, practice), then one line each for soon, locked and own papers
- Phone subject pages: the subject's name as headline, four tabs that fit and stay at the top, the
  radar's next step after the content instead of on top of it. PC: tabs moved under the headline
- Checked by `e2e/nav.spec.ts`
- [ ] Prince has looked at home and `/s/ds` on a phone and on a PC

## Phase 8.6 — The phone redesign (from 21 Dec)

Why: the app is judged on phones, where only home had the new look and stood still, and "my subjects" differed per page.

Part 1, sync and home:
- [x] One list of my subjects (`src/lib/mine.ts`) for home, `/subjects` and the focus timer: the student's own, then ours.
      One of ours gets on it with a tap ("add to mine"), by practising or by finishing a mock, and can be taken off again
- [x] The focus timer takes the student's own subjects. Their squad sees no subject for those
- [x] Phone home moves (`PhoneOpening.tsx`, `QuestionBack.tsx`, `hops.ts`): the q jumps from the headline over the papers,
      the cards rise, and a q lands on the number of repeats. Once, then it rests; transform and opacity style moves only,
      no code per frame. Measured with the CPU slowed 6x at 360x640 and 390x844: 60 frames a second, worst frame 18 ms
- [x] Prince looked (21 Dec): wanted a new front page, scrolling like on a PC, and a much smaller "add your papers" box.
      Now: big headline on paper, two buttons in one row, the papers behind a panel that peeks over the bar, and
      below it the story (`PhoneStory.tsx`): same question in three years, every question read, the pattern, your turn.
      It is also under the subject cards. The browser scrolls it, no scroll code of ours: 60 frames a second at 6x slower
- [x] Prince looked again (21 Dec): the four thin papers with the red line were unattractive, he wanted a hook. Now four big
      tilted year cards, the same q turning up on each ("new here" to "main character"), and a tab that asks "okay, who is
      this q?". The first panel below answers it, and the cards slide apart as you scroll
- [x] Prince has looked at the year cards ("so cool")
- [x] No years on the landing pages (Prince, 21 Dec: they pile up as time passes). The story on phone and PC says "three different papers" with question numbers
- [x] New PC opening, picked by Prince from three: one sentence over three panels, "drop your papers in. we catch the repeats.
      you practise those first." The q lands on each panel, which then does what it says (`Opening.tsx`). The headline and
      the scroll story after it stay
- [x] The phone's first screen explains déjà q too (Prince, 21 Dec: "user wont understand our product"): one line under the
      headline, and the PC's sentence on three big cards that act it out as the q lands. Its story has the PC's order
- [ ] Prince has looked at the finished PC opening and the phone's first screen

Review before deploy (21 Dec, Prince asked for a quality check of every page; batch 1 on branch `qa-batch-1`):
- [x] "add my papers" login says why ("log in to add your papers."), and the way to a first radar is counted: step 1 of 3 to 3 of 3
- [x] Phone subject pages say what each tab is for; a failed subject or list load has a "try again" button
- [x] A running focus shows its time in the bottom bar on every page; every page names itself in the browser tab
- [x] Speed: every page except home downloads when first opened (first visit 610 to 415 KB of script, 192 to 137 KB gzipped),
      the likely next pages are fetched while the phone is idle, the device session is ready before "practice" is tapped
      (0.41 s to 0.23 s), the headline font is preloaded (home layout shift 0.14 to 0)
- [x] Batch 2 (PR 17, deployed 21 Dec): explain aura, NPC, declassify, wrapped, receipt; one way to add a paper (`/upload` vs `/s/<code>/add`);
      "practise these" on the phone's repeats page; text under 12 px; press feedback on buttons; `/s/DS` in capitals

Part 2, study pages in the new look (branch `phone-study-pages`): radar, repeats, mock, practice, Wrapped, own subjects
and papers, plus the pop-ups for aura, a new tier and a finished scan. The PC pages keep their look. Also:
- [x] One way in for papers: `/upload` lists the student's own subjects too and leads to `/s/<code>/add`
- [x] The "on a break" page for own subjects (`NotNow`) no longer names Data Structures
- [x] A subject opened with an unlock goes on the student's list by itself
- [x] Every phone page walked with a script for old leftovers (mono, shadows, tilt, dashes, tiny text): only the passport book is left,
      on purpose. The logged-in pages of an own subject are walked by `own.spec.ts`

Part 3 (branch `phone-other-pages`): squad, focus, phone-down, break, passport frame, login, alias, unlock, invited, not found and
privacy: one flat colour per page, no mono labels, stickers or tilt. One deploy after it, for PR 18, part 2 and part 3 (Prince, 21 Dec).
- [ ] Prince has looked at every phone page in the new look
Not old on purpose, ask Prince first: passport, printed mock paper, receipt, share cards.

## Phase 8.7 — The owner's numbers (22 Dec)

Visits and taps as anonymous totals, so Prince can see what is used without following anybody.
- [x] Part 1: `daily_counts`, `POST /api/count` (no session, own limit), `GET /api/admin/numbers?days=7|30|90`, counting in the app
      (`src/lib/count.ts`: "first time today" is decided in the browser; off for Do Not Track, Global Privacy Control and scripted browsers),
      and the text on /privacy
- [x] Part 2: a "numbers" tab on /admin: visitors per day, pages, subjects, hours, phone or PC, actions, where people stop.
      Opening it stops that browser from being counted

## Phase 8.8 — Search and link previews (22 Dec)

- [x] Each page's title, description and preview tags come from the server (`server/lib/head.ts`), because WhatsApp and
      other apps read only the HTML. Every description carries "not a prediction"
- [x] One preview picture, `public/og.png` (1200×630), drawn by `node scripts/preview-image.mjs`
- [x] `robots.txt`, `sitemap.xml` (home, privacy, open subjects with papers); private and personal pages say noindex;
      an address that is no page answers 404
- [ ] After the deploy: send the live link in WhatsApp and check the preview; add the site to Google Search Console (Prince)

## Phase 8.9 — Deeper numbers (22 Dec)

- [x] Still totals from a fixed list: where a visit came from (one word, worked out in the browser; app links carry
      `?from=share`, which the app takes out of the address bar), time on a page in three bands, how fast the app
      showed in four bands per screen, and five kinds of breakage (never the message)
- [x] `/admin/numbers` also gives the period just before and the app's own totals (squads, papers, mocks, focus
      minutes…); `/admin/numbers/trend` gives one thing day by day
- [x] The numbers tab: "vs before" on every tile and bar, a day-by-day line for anything, and panels for sources,
      what broke, time on a page, speed and the app so far. Privacy page lists every new thing
- [ ] Prince: post links with `?from=instagram` (or whatsapp, youtube) where it helps tell the sources apart

## Phase 8.10 — Exam countdown (22 Dec)

- [x] `/s/<code>/plan`: pick the exam date and every current-syllabus topic gets a day, most years asked first,
      never-asked ones last ("don't skip"), one day to go over it all from a week out, the mock the day before
      (`shared/plan.ts`, pure and tested)
- [x] Tick topics off; missed days become "catch up", and "spread what's left from today" makes the plan again
- [x] Kept on the server with the device (`/api/plans/:code`, migration 010, merged on login), so it is the same in
      every browser a student logs in on; this browser keeps a copy (`dq-plan-<code>`) for offline. The privacy page
      says so; the disclaimer is on the page
- [x] On phones it is a card under "more from this subject", on a PC a lime pill next to the subject's name
- [x] Subjects students add show a word from their name in the address (`/s/oopj`, `src/lib/subjectCode.tsx`);
      an address with the code still works and is swapped for the word

## Phase 9 — Ship + submit (27–31 Dec)

- Deploy the final build to the same Embarko app and test the live link on 2 phones.
- Download /api/admin/backup daily until results (Embarko keeps no backups).
- Shoot the video (40 s – 3 min, vertical): hook → app on screen → how it went
  live on Embarko → wow moment (Wrapped / déjà q moment) → the embarko.app link.
- Submit app link + post link **early (by 28 Dec)**, then resubmit if you improve it.
- Bonus points: get your teammates to submit, write on Medium, LinkedIn, X and Reddit
  with both hashtags, and claim the points under "My points".
- Keep the app live and the post public until results on 9 Jan.
