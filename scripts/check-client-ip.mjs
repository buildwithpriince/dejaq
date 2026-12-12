#!/usr/bin/env node
// Checks, from outside, which IP the live app sees as req.ip. No debug route needed.
//
//   npm run check:ip                      checks https://dejaq.embarko.app
//   npm run check:ip -- https://dejaq--preview.embarko.app   (any deployed URL;
//                                         locally (a) always fails: there is no proxy)
//
// How: express-rate-limit puts a partition key in the RateLimit-Policy header,
// pk = base64(first 12 hex chars of sha256(req.ip)). We hash this machine's public
// IPv4 the same way and compare. IPs are never printed, only "match" / "no match".
//
// Pass when: (a) the plain request matches this machine's IP, and (b) a request
// with a fake X-Forwarded-For gives the same key (the spoof is ignored).
// To check from your phone's network, run it on a laptop using the phone's hotspot.

import { createHash } from "node:crypto";
import https from "node:https";
import http from "node:http";

const target = new URL("/api/health", process.argv[2] ?? "https://dejaq.embarko.app");

function get(url, headers = {}) {
  const lib = url.protocol === "http:" ? http : https;
  return new Promise((resolve, reject) => {
    const req = lib.get(url, { headers, family: 4 }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ headers: res.headers, body }));
    });
    req.on("error", reject);
    req.setTimeout(15_000, () => req.destroy(new Error("timed out")));
  });
}

const pkOf = (ip) =>
  Buffer.from(createHash("sha256").update(ip).digest("hex").slice(0, 12)).toString("base64");

async function livePk(headers) {
  const { headers: h } = await get(target, headers);
  const m = /pk=:([^:]+):/.exec(String(h["ratelimit-policy"] ?? ""));
  if (!m) throw new Error("no RateLimit-Policy pk header on /api/health (is the rate limiter on?)");
  return m[1];
}

async function main() {
  const { body: myIp } = await get(new URL("https://api.ipify.org"));
  const mine = pkOf(myIp.trim());
  const plain = await livePk({});
  const spoofed = await livePk({ "X-Forwarded-For": "203.0.113.9" });

  const a = plain === mine;
  const b = spoofed === plain;
  console.log(`target: ${target.origin}`);
  console.log(`(a) req.ip is this machine's public IP:   ${a ? "PASS" : "FAIL (app sees a different IP)"}`);
  console.log(`(b) fake X-Forwarded-For is ignored:      ${b ? "PASS" : "FAIL (client can spoof req.ip)"}`);
  process.exit(a && b ? 0 : 1);
}

main().catch((err) => {
  console.error(`check-client-ip: ${err.message}`);
  process.exit(2);
});
