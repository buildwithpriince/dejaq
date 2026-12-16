// Who may open which subject: open ones are for everyone, locked ones only for
// devices that declassified them.

import type { CatalogEntry } from "../../shared/catalog.js";
import type { DB } from "./db/index.js";
import type { SessionDevice } from "./db/devices.js";
import { hasUnlock } from "./db/unlocks.js";

export function canOpen(db: DB, device: SessionDevice | null, entry: CatalogEntry): boolean {
  return entry.access === "open" || (device !== null && hasUnlock(db, device.id, entry.code));
}
