import type { SessionDevice } from "./lib/db/devices.js";

declare global {
  namespace Express {
    interface Request {
      /** Set by sessionMiddleware: the device for a valid session cookie, else null. */
      device: SessionDevice | null;
    }
  }
}

export {};
