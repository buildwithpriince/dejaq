import { isAbsolute, resolve } from "node:path";
import { z } from "zod";
import { ROOT_DIR } from "./paths.js";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  // Relative paths resolve against the project root. On Embarko, point this at
  // persistent storage outside the code folder (code is wiped on redeploy).
  DATA_DIR: z.string().min(1).default(".data"),
});

export type Env = Omit<z.infer<typeof EnvSchema>, "DATA_DIR"> & { DATA_DIR: string };

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    // Name the bad keys only; never print values (they may be secrets).
    const keys = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid environment variables: ${keys}`);
  }
  const env = parsed.data;
  const dataDir = isAbsolute(env.DATA_DIR) ? env.DATA_DIR : resolve(ROOT_DIR, env.DATA_DIR);
  return { ...env, DATA_DIR: dataDir };
}
