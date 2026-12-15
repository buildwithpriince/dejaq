// The anonymous device session on the client. The token is an httpOnly cookie, so
// this code never sees it: it only asks the server to make sure one exists.

import { HttpError } from "./subjects";

let ready: Promise<void> | null = null;

/** Makes sure this browser has a device session. One request per page load. */
export function ensureSession(): Promise<void> {
  if (!ready) {
    ready = post("/api/session", {}).then(() => undefined);
    // Don't keep a failure: the next call retries.
    ready.catch(() => (ready = null));
  }
  return ready;
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new HttpError(res.status);
  return (await res.json()) as T;
}

/** GET as this device. */
export async function getMine<T>(url: string): Promise<T> {
  await ensureSession();
  const res = await fetch(url, { headers: { Accept: "application/json" }, credentials: "same-origin" });
  if (!res.ok) throw new HttpError(res.status);
  return (await res.json()) as T;
}

/** POST as this device. */
export async function postMine<T>(url: string, body: unknown): Promise<T> {
  await ensureSession();
  return post<T>(url, body);
}
