# déjà q

**you've seen this question before.**

A mobile-first web app for MSU Baroda students that turns previous-year question papers
into a pattern radar, mock papers and practice. Built for the Embarko Student Challenge
(#DeployWithEmbarko).

Live: https://dejaq.embarko.app

> patterns from past papers, not a prediction. study the full syllabus.

## What you can do

- **Radar** for a subject: topic by year, marks weight, repeat offenders, question style.
- **Wrapped** and **Receipt**: the same patterns as a tap-through story and a share card.
- **Mock paper** and **practice** with a syllabus coverage meter.
- **Upload your own papers** to get a personal radar.
- **Squads**, a focus timer, a study passport and a short break game.

Data Structures is open today (papers from 2023 to 2026). Other subjects are not ready yet.

## Privacy

You start with a random alias and need no login. If you want your data on all your devices, you can log
in with Google; other students still only see your alias, and a phone number is optional.
The app's privacy page (`/privacy`) lists what is stored and how to delete it.

## Run it locally

Needs Node 22.12 or newer.

```bash
npm ci
npm run dev
```

The production way, as Embarko runs it:

```bash
npm run build
npm start
```

Settings are env vars, listed in [.env.example](.env.example). Uploading papers needs the
three `AI_*` variables, and logging in needs the two `SUPABASE_*` and two `GOOGLE_*` ones
([docs/SETUP-ACCOUNTS.md](docs/SETUP-ACCOUNTS.md)). Everything else works without them.

## Check it

```bash
npm run typecheck
npm test
npm run e2e
```

## How it is built

One Node process: Express serves `/api/*` and the built React (Vite) app, with SQLite for
data, and Supabase for logins and study profiles only. The radar for preloaded subjects is computed from committed JSON, so it needs no AI
call. See [docs/SPEC.md](docs/SPEC.md).
