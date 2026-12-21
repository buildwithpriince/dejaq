import { isAbsolute, resolve } from "node:path";
import { z } from "zod";
import { ROOT_DIR } from "./paths.js";

/** Short enough to paste, far too long to guess. */
const ADMIN_TOKEN_MIN = 24;

// A variable left empty in the host's form means "not set".
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  // Relative paths resolve against the project root. On Embarko, point this at
  // persistent storage outside the code folder (code is wiped on redeploy).
  DATA_DIR: z.string().min(1).default(".data"),
  // Reading uploaded papers. Without all three, personal uploads are switched off and
  // contributed papers go to review unread.
  AI_PROVIDER: optional(z.string()),
  AI_MODEL: optional(z.string().regex(/^[A-Za-z0-9._-]{1,80}$/)),
  AI_API_KEY: optional(z.string()),
  // Only for tests: talks to a stand-in instead of the real provider.
  AI_BASE_URL: optional(z.url()),
  // AI calls per day (IST) for the whole app. One personal upload uses 2 to 4.
  AI_DAILY_CAP: optional(z.coerce.number().int().min(0).max(100_000)).transform((n) => n ?? 100),
  // Accounts (docs/PLAN-ACCOUNTS.md). Without them, nobody can log in and the rest works as before.
  SUPABASE_URL: optional(z.url({ protocol: /^https?$/ })),
  SUPABASE_SECRET_KEY: optional(z.string().min(20)),
  // The key of our login at Google. Accounts need these two as well.
  GOOGLE_CLIENT_ID: optional(z.string().regex(/^[\w-]+\.apps\.googleusercontent\.com$/)),
  GOOGLE_CLIENT_SECRET: optional(z.string().min(10)),
  // Only for tests: talks to a stand-in instead of Google.
  GOOGLE_URL: optional(z.url({ protocol: /^https?$/ })),
  // Where a login comes back to. Only needed when it isn't the live address or localhost:PORT.
  APP_URL: optional(z.url({ protocol: /^https?$/ })),
  // Opens /admin. Unset = the admin routes stay closed.
  ADMIN_TOKEN: optional(z.string().min(ADMIN_TOKEN_MIN)),
});

export type Env = Omit<z.infer<typeof EnvSchema>, "DATA_DIR"> & { DATA_DIR: string };

/** These switch extras on. A typo in one turns its feature off; it must not stop the site. */
const EXTRAS = ["AI_PROVIDER", "AI_MODEL", "AI_API_KEY", "AI_BASE_URL", "AI_DAILY_CAP", "SUPABASE_URL", "SUPABASE_SECRET_KEY", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_URL", "APP_URL", "ADMIN_TOKEN"];

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  let parsed = EnvSchema.safeParse(source);
  const badExtras = parsed.success ? [] : parsed.error.issues.map((i) => String(i.path[0])).filter((k) => EXTRAS.includes(k));
  if (badExtras.length > 0) {
    console.warn(`[env] ignored, not valid: ${badExtras.join(", ")}`);
    parsed = EnvSchema.safeParse({ ...source, ...Object.fromEntries(badExtras.map((k) => [k, ""])) });
  }
  if (!parsed.success) {
    // Name the bad keys only; never print values (they may be secrets).
    const keys = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid environment variables: ${keys}`);
  }
  const env = parsed.data;
  const dataDir = isAbsolute(env.DATA_DIR) ? env.DATA_DIR : resolve(ROOT_DIR, env.DATA_DIR);
  return { ...env, DATA_DIR: dataDir };
}
