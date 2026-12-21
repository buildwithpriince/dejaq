// The anonymous device session on the client. The token is an httpOnly cookie, so
// this code never sees it: it only asks the server to make sure one exists.

import { countError } from "./count";
import { HttpError } from "./subjects";

let ready: Promise<void> | null = null;

/** Makes sure this browser has a device session. One request per page load. */
export function ensureSession(): Promise<void> {
  return ready ?? startWith(send("POST", "/api/session", {}));
}

/** Uses a request that hands out the session cookie (an opened invite link) as this page's session. */
export function startWith(request: Promise<unknown>): Promise<void> {
  const mine: Promise<void> = request.then(() => undefined);
  ready = mine;
  // Don't keep a failure: the next call retries.
  mine.catch(() => {
    if (ready === mine) ready = null;
  });
  return mine;
}

/** After deleting this device's data: the next call that needs a session starts a new one. */
export function forgetSession(): void {
  ready = null;
}

/** One JSON request with the session cookie. Throws HttpError on anything but 2xx. */
export async function send<T>(method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    credentials: "same-origin",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!res.ok) {
    if (res.status >= 500) countError("server");
    void res.body?.cancel(); // nobody reads it, and unread it keeps the connection busy
    throw new HttpError(res.status);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** GET as this device. */
export async function getMine<T>(url: string): Promise<T> {
  await ensureSession();
  return send<T>("GET", url);
}

/** POST as this device. */
export async function postMine<T>(url: string, body: unknown): Promise<T> {
  await ensureSession();
  return send<T>("POST", url, body);
}

/** PUT as this device. */
export async function putMine<T>(url: string, body: unknown): Promise<T> {
  await ensureSession();
  return send<T>("PUT", url, body);
}
