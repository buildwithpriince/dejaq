import express from "express";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { TRUST_PROXY_HOPS } from "../server/app.js";
import { makeTestApp } from "./helpers.js";

// Embarko: X-Forwarded-For = [client, edge], and the socket peer is another proxy.
// In supertest the socket peer (127.0.0.1) plays that second proxy.
describe("trust proxy", () => {
  const t = makeTestApp();
  afterAll(() => t.cleanup());

  it("createApp trusts exactly two proxy hops", () => {
    expect(TRUST_PROXY_HOPS).toBe(2);
    expect(t.app.get("trust proxy")).toBe(2);
  });

  const probe = express();
  probe.set("trust proxy", TRUST_PROXY_HOPS);
  probe.get("/ip", (req, res) => {
    res.json({ ip: req.ip });
  });

  it("two X-Forwarded-For hops resolve to the first (client) address", async () => {
    const res = await request(probe).get("/ip").set("X-Forwarded-For", "198.51.100.7, 10.1.2.3");
    expect(res.body.ip).toBe("198.51.100.7");
  });

  it("a fake entry prepended by the client is ignored", async () => {
    const res = await request(probe)
      .get("/ip")
      .set("X-Forwarded-For", "203.0.113.9, 198.51.100.7, 10.1.2.3");
    expect(res.body.ip).toBe("198.51.100.7");
  });

  it("X-Real-IP is never used", async () => {
    const res = await request(probe)
      .get("/ip")
      .set("X-Real-IP", "203.0.113.9")
      .set("X-Forwarded-For", "198.51.100.7, 10.1.2.3");
    expect(res.body.ip).toBe("198.51.100.7");
  });
});
