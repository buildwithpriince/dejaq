import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import cookieParser from "cookie-parser";
import express, { type ErrorRequestHandler, type Request, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { makeAi, type Ai } from "./lib/ai.js";
import type { DB } from "./lib/db/index.js";
import type { Env } from "./lib/env.js";
import { SPA_DIR } from "./lib/paths.js";
import { aFewAtOnce } from "./lib/limits.js";
import { ownSubjects } from "./lib/ownSubjects.js";
import { precompressed } from "./lib/precompressed.js";
import { purgeNetworkCounts } from "./lib/db/invites.js";
import { loadNetworkSalt, networkHasher } from "./lib/network.js";
import { sameOriginOnly } from "./lib/sameOrigin.js";
import { newDeviceLimiter, sessionMiddleware } from "./lib/session.js";
import { loadSubjects, type SubjectStore } from "./lib/subjects.js";
import { uploadFiles } from "./lib/uploadFiles.js";
import { uploadReader } from "./lib/uploadReader.js";
import { makeSupabase } from "./lib/db/supabase.js";
import { headFor, headTags, robotsTxt, sitemapXml, withHead } from "./lib/head.js";
import { appUrl, googleKeys } from "./lib/login.js";
import { accountRouter, supabaseDown } from "./routes/account.js";
import { adminRouter } from "./routes/admin.js";
import { countRouter } from "./routes/count.js";
import { focusRouter } from "./routes/focus.js";
import { healthRouter } from "./routes/health.js";
import { invitesRouter } from "./routes/invites.js";
import { meRouter } from "./routes/me.js";
import { ownRouter } from "./routes/own.js";
import { plansRouter } from "./routes/plans.js";
import { practiceRouter } from "./routes/practice.js";
import { reportsRouter } from "./routes/reports.js";
import { sessionRouter } from "./routes/session.js";
import { squadsRouter } from "./routes/squads.js";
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

/** Uploads being received at the same time, each up to about 18 MB of memory. */
const FILES_AT_ONCE = 4;

/** The focus heartbeat (every 30 s) and the squad board (every 15 s). */
const POLLING = /^(POST \/focus\/beat|GET \/squads\/[0-9a-f]{32}\/live)$/;
/** Per 15 min. Enough for about 30 phones on one address that all study with the board open. */
export const POLLS_PER_IP = 3000;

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
  // are cheap and one page load fetches several of them). The two calls an open app
  // repeats by itself are counted apart: a squad on one hostel wifi would use up 300 in
  // minutes and lock out the whole network. They are limited per device as well.
  const isPoll = (req: Request) => POLLING.test(`${req.method} ${req.path}`);
  // Has its own limit (routes/count.ts).
  const isCount = (req: Request) => req.method === "POST" && req.path === "/count";
  const tooMany: RequestHandler = (_req, res) => {
    res.status(429).json({ error: "too many requests, slow down" });
  };
  const pollLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: POLLS_PER_IP,
    standardHeaders: false,
    legacyHeaders: false,
    skip: (req) => !isPoll(req),
    handler: tooMany,
  });
  const globalLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    skip: (req) => isPoll(req) || isCount(req),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: tooMany,
  });

  const networkHash = networkHasher(loadNetworkSalt(env.DATA_DIR));
  purgeNetworkCounts(db, Date.now());
  const supabase = googleKeys(env) ? makeSupabase(env) : null;
  if (!supabase && (env.SUPABASE_URL || env.GOOGLE_CLIENT_ID)) {
    console.warn("[env] accounts are off: they need SUPABASE_URL, SUPABASE_SECRET_KEY, GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET");
  }
  const newDeviceLimit = newDeviceLimiter();
  const files = uploadFiles(env.DATA_DIR);
  const reader = uploadReader({ db, env, files, subjects, ai, supabase });
  const own = ownSubjects(supabase);
  const receiving = aFewAtOnce(FILES_AT_ONCE);

  const api = express.Router();
  api.use(pollLimit, globalLimit);
  api.use(sameOriginOnly);
  api.use(express.json({ limit: "100kb" }));
  api.use(cookieParser());
  api.use(sessionMiddleware(db, env));
  api.use(healthRouter(db));
  api.use(countRouter(db));
  api.use(sessionRouter(db, env, newDeviceLimit));
  api.use(meRouter(db, env, networkHash, files, subjects, supabase));
  api.use(accountRouter(db, env, supabase));
  api.use(invitesRouter(db, env, subjects, newDeviceLimit));
  api.use(subjectsRouter(db, subjects, networkHash, supabase !== null));
  api.use(practiceRouter(db, subjects, networkHash, own));
  api.use(plansRouter(db));
  api.use(focusRouter(db, subjects, own));
  api.use(squadsRouter(db));
  api.use(reportsRouter(db, subjects));
  api.use(uploadsRouter({ db, files, subjects, reader, receiving }));
  api.use(ownRouter({ db, files, reader, supabase, own, receiving }));
  api.use(adminRouter({ db, env, files, reader, subjects, supabase }));
  api.use((_req, res) => {
    res.status(404).json({ error: "not found" });
  });
  api.use(supabaseDown);
  app.use("/api", api);

  // For search engines. The address is our own, never the Host header.
  const base = appUrl(env);
  app.get("/robots.txt", (_req, res) => {
    res.set("Cache-Control", "public, max-age=3600").type("text/plain").send(robotsTxt(base));
  });
  app.get("/sitemap.xml", (_req, res) => {
    res.set("Cache-Control", "public, max-age=3600").type("application/xml").send(sitemapXml(base, subjects));
  });

  // Built SPA: hashed assets are immutable; index.html must always revalidate.
  app.use("/assets", precompressed(join(spaDir, "assets")));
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
  // Each page gets its own title and preview (lib/head.ts), and an address that is no page says 404.
  const indexHtml = join(spaDir, "index.html");
  let shell: string | null = null; // the file is replaced only by a new build, which restarts the server
  app.get("/{*path}", (req, res) => {
    if (extname(req.path) || !existsSync(indexHtml)) {
      res.status(404).type("text/plain").send("not found");
      return;
    }
    shell ??= readFileSync(indexHtml, "utf8");
    const head = headFor(req.path, subjects);
    res.status(head.status).set("Cache-Control", "no-cache").type("html").send(withHead(shell, headTags(head, req.path, base)));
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
