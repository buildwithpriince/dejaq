# Backups

Embarko keeps no backups. If its disk is lost, these are the only copy.

## What is backed up

- **The database** (`dejaq.db`): devices, aliases, squads, focus time, aura, stamps, practice, mocks,
  countdowns, uploads' records and the visitor totals. SQLite's online backup makes a consistent copy
  while the app runs.
- **The uploaded files** (`${DATA_DIR}/uploads/`): page pictures of papers students added, and files
  waiting for review.

Not backed up:

- **Supabase** (logins, profiles, colleges, added subjects and papers): it keeps its own short history.
- **The network salt**: it stays on the server on purpose. A restored copy makes a new one, so that
  day's per-network limits start again.

## Make a backup

Set the admin token in the shell (never in a file), then run:

```powershell
$env:ADMIN_TOKEN = "<the ADMIN_TOKEN from Embarko's App setup tab>"
npm run backup
```

It wakes the app, downloads the database and checks that it opens and passes SQLite's integrity
check. Then it downloads only the uploaded files it doesn't have yet, one at a time (the server has
256 MB of memory). A run that fails keeps nothing, and the earlier backups stay as they were.

Backups go to `D:\dejaq-backups` (a `dejaq-backups` folder next to the project), so they are never
committed or deployed. Each run is a folder named for India time, like `2026-12-22-153005`, holding
`dejaq.db` and `files.json`. The files themselves are kept once, in `files/`.

- `npm run backup -- --keep 30` keeps more than the default 14.
- `BACKUP_DIR` and `BACKUP_URL` change where backups go and which app they come from.

**Deleted data leaves the backups too.** Only the newest 14 are kept, and a file no kept backup lists is
deleted. The privacy page promises this, so don't copy backups anywhere else.

## Look at a backup, or restore one

```powershell
npm run backup -- --restore-to D:\dejaq-restore
```

That builds a data folder (`dejaq.db` and `uploads/`) from the newest backup. You can run the app on it
locally with `$env:DATA_DIR = "D:\dejaq-restore"; npm start`.

Putting it back on the live app isn't built. `DATA_DIR` on Embarko can only be reached through the
app, and a route that replaces the database is risky enough to build only when it is needed.
