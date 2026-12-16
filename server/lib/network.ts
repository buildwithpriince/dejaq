// Which network a request comes from, as a salted hash (SPEC §5). Full IP
// addresses are never stored or logged.

import { createHmac, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { isIPv4, isIPv6 } from "node:net";
import { join } from "node:path";

const SALT_FILE = "network-salt";

/**
 * The salt, made once per install. It sits next to the database and not inside it,
 * so a copy of the database alone can't be turned back into networks (there are
 * only 16 million IPv4 /24s to try).
 */
export function loadNetworkSalt(dataDir: string): Buffer {
  const path = join(dataDir, SALT_FILE);
  try {
    const salt = readFileSync(path);
    if (salt.length === 32) return salt;
  } catch {
    // first boot
  }
  const salt = randomBytes(32);
  writeFileSync(path, salt, { mode: 0o600 });
  return salt;
}

/** "203.0.113" for IPv4 (/24), the first 56 bits for IPv6 (one home or phone). */
export function networkPrefix(ip: string): string {
  const v4 = ip.replace(/^::ffff:(?=\d+\.)/i, "");
  if (isIPv4(v4)) return v4.split(".").slice(0, 3).join(".");
  if (!isIPv6(ip)) return "unknown";
  const [head = "", tail] = ip.split("%")[0]!.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  const hex = groups.map((g) => g.padStart(4, "0")).join("");
  return `v6:${hex.slice(0, 14).toLowerCase()}`;
}

export type NetworkHash = (ip: string | undefined) => string;

export function networkHasher(salt: Buffer): NetworkHash {
  return (ip) => createHmac("sha256", salt).update(networkPrefix(ip ?? "")).digest("hex");
}
