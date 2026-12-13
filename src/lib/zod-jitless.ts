// Imported first in main.tsx, before any module builds a zod schema.
// Zod's JIT probes for eval with `new Function` when a schema is created. The
// error is caught, but our strict CSP (no 'unsafe-eval') still reports it as a
// violation, so switch the JIT off on the client.
import { config } from "zod";

config({ jitless: true });
