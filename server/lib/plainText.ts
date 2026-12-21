// Text a student types, before it is stored: one line, no control characters, nothing that
// looks like a tag.

import { z } from "zod";
import { keyOf } from "../../shared/account.js";

/** Plain text in one line. It must have at least one letter or digit. */
export const plainText = (min: number, max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((s) => s.normalize("NFKC").replace(/\s+/g, " ").trim())
    .pipe(z.string().min(min).max(max).regex(/^[^\p{Cc}\p{Cf}<>]*$/u))
    .refine((s) => min === 0 || keyOf(s) !== "");
