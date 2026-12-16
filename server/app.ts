import { existsSync } from "node:fs";
import { extname, join } from "node:path";
import cookieParser from "cookie-parser";
import express, { type ErrorRequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { makeAi, type Ai } from "./lib/ai.js";
import type { DB } from "./lib/db/index.js";
import type { Env } from "./lib/env.js";
import { SPA_DIR } from "./lib/paths.js";
import { purgeNetworkCounts } from "./lib/db/invites.js";
import { loadNetworkSalt, networkHasher } from "./lib/network.js";
import { newDeviceLimiter, sessionMiddleware } from "./lib/session.js";
import { loadSubjects, type SubjectStore } from "./lib/subjects.js";
import { uploadFiles } from "./lib/uploadFiles.js";
import { uploadReader } from "./lib/uploadReader.js";
import { adminRouter } from "./routes/admin.js";
import { healthRouter } from "./routes/health.js";
import { invitesRouter } from "./routes/invites.js";
import { meRouter } from "./routes/me.js";
import { practiceRouter } from "./routes/practice.js";
import { sessionRouter } from "./routes/session.js";
import { subjectsRouter } from "./routes/subjects.js";
import { uploadsRouter } from "./routes/uploads.js";

export type AppDeps = {
  db: DB;
  env: Env;
  /** Folder with the built SPA. Defaults to dist/ at the project root. */
  spaDir?: string;
  /** Preloaded subject data. Defaults to data/subjects/ at the project root. */
  subjects?: SubjectStore;
  /** Reads uploaded papers. Defaults to the provider in the env vars; null = off. */
  ai?: Ai | null;
};

/**
 * Embarko has two proxies in front of the app: X-Forwarded-For arrives as
 * [client, Embarko edge] and the socket peer is a second proxy. Trusting 2 hops
 * makes req.ip the real client and ignores anything a client prepends itself.
 * (1 would give the edge's IP, so every user would share one rate limit.)
 */
export const TRUST_PROXY_HOPS = 2;

export function createApp({ db, env, spaDir = SPA_DIR, subjects = loadSubjects(), ai = makeAi(env) }: AppDeps) {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", TRUST_PROXY_HOPS);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", "data:", "blob:"],
          fontSrc: ["'self'", "data:"],
          styleSrc: ["'self'"],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          // Not covered by default-src, so set them explicitly.
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
      // Matches frame-ancestors 'none' for older browsers.
      xFrameOptions: { action: "deny" },
    }),
  );

  // Global limit: 300 requests / 15 min per IP, on the API only (static files
  // are cheap and one page load fetches several of them).
  const globalLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: "too many requests, slow down" });
    },
  });

  const networkHash = networkHasher(loadNetworkSalt(env.DATA_DIR));
  purgeNetworkCounts(db, Date.now());
  const newDeviceLimit = newDeviceLimiter();
  const files = uploadFiles(env.DATA_DIR);
  const reader = uploadReader({ db, env, files, subjects, ai });

  const api = express.Router();
  api.use(globalLimit);
  api.use(express.json({ limit: "100kb" }));
  api.use(cookieParser());
  api.use(sessionMiddleware(db));
  api.use(healthRouter(db));
  api.use(sessionRouter(db, env, newDeviceLimit));
  api.use(meRouter(db, env, networkHash, files));
  api.use(invitesRouter(db, env, subjects, newDeviceLimit));
  api.use(subjectsRouter(db, subjects, networkHash));
  api.use(practiceRouter(db, subjects, networkHash));
  api.use(uploadsRouter({ db, files, subjects, reader }));
  api.use(adminRouter({ db, env, files, reader }));
  api.use((_req, res) => {
    res.status(404).json({ error: "not found" });
  });
  app.use("/api", api);

  // Built SPA: hashed assets are immutable; index.html must always revalidate.
  app.use(
    "/assets",
    express.static(join(spaDir, "assets"), { immutable: true, maxAge: "1y", index: false }),
  );
  // The service worker decides what stays offline, so a new one must be found at once.
  app.get("/sw.js", (_req, res, next) => {
    res.set("Cache-Control", "no-cache");
    next();
  });
  app.use(
    express.static(spaDir, {
      index: false,
      setHeaders: (res, path) => {
        if (!path.endsWith("sw.js")) res.set("Cache-Control", "public, max-age=3600");
      },
    }),
  );

  // Client-side routes fall back to index.html. Paths with a file extension
  // that didn't match a real file are a plain 404, not the HTML shell.
  const indexHtml = join(spaDir, "index.html");
  app.get("/{*path}", (req, res) => {
    if (extname(req.path) || !existsSync(indexHtml)) {
      res.status(404).type("text/plain").send("not found");
      return;
    }
    res.set("Cache-Control", "no-cache").sendFile(indexHtml);
  });

  const onError: ErrorRequestHandler = (err, req, res, _next) => {
    const status =
      typeof err?.status === "number" && err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status >= 500) {
      // Log method, path and the error only: never cookies, bodies or IPs.
      console.error(`[error] ${req.method} ${req.path}:`, err);
    }
    if (res.headersSent) return;
    res.status(status).json({ error: status === 500 ? "something went wrong" : "bad request" });
  };
  app.use(onError);

  return app;
}
