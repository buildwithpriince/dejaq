// Uploaded files on disk: ${DATA_DIR}/uploads/<random name>, outside the code and
// outside anything the web server serves. The name a student's file had is never used.

import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const NAME = /^[a-f0-9]{32}$/;

/** All waiting files together. Keeps a flood of uploads from filling the disk the database lives on. */
export const STORAGE_MAX_BYTES = 300 * 1024 * 1024;
/** Contributed papers wait for a person, so a pile of them may not block papers that are read at once. */
export const REVIEW_MAX_BYTES = 240 * 1024 * 1024;

export type UploadFiles = ReturnType<typeof uploadFiles>;

export function uploadFiles(dataDir: string) {
  const dir = join(dataDir, "uploads");
  mkdirSync(dir, { recursive: true, mode: 0o700 });

  // Names come from our own database, but a path is only ever built from 32 hex characters.
  const path = (name: string) => {
    if (!NAME.test(name)) throw new Error("bad upload file name");
    return join(dir, name);
  };

  return {
    hasRoomFor: (bytes: number, forReview: boolean): boolean =>
      readdirSync(dir).reduce((sum, f) => sum + statSync(join(dir, f)).size, 0) + bytes <= (forReview ? REVIEW_MAX_BYTES : STORAGE_MAX_BYTES),

    save(data: Buffer): string {
      const name = randomBytes(16).toString("hex");
      writeFileSync(path(name), data, { mode: 0o600, flag: "wx" });
      return name;
    },

    read: (name: string): Buffer => readFileSync(path(name)),

    /** Every stored file with its size, for the backup (scripts/backup.mjs). */
    list: (): { name: string; size: number }[] =>
      readdirSync(dir)
        .filter((f) => NAME.test(f))
        .map((name) => ({ name, size: statSync(join(dir, name)).size }))
        .sort((a, b) => a.name.localeCompare(b.name)),

    /** Where a file is, for streaming it without holding it in memory. null = no such file. */
    pathOf: (name: string): string | null => (NAME.test(name) && existsSync(path(name)) ? path(name) : null),

    /** Deletes a file. Never fails over a missing or odd one: "" means there was none. */
    remove(name: string): void {
      if (NAME.test(name)) rmSync(path(name), { force: true });
    },

    /** Deletes everything no row points at anymore (a crash between two steps). */
    sweep(inUse: ReadonlySet<string>): void {
      for (const f of readdirSync(dir)) if (!inUse.has(f)) rmSync(join(dir, f), { force: true });
    },
  };
}
