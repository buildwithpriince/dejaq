// The Gemini adapter against a stand-in server: what is sent, and what happens with
// every kind of answer. No real provider, no key.

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { makeAi, providerSchema } from "../server/lib/ai.js";
import { loadEnv } from "../server/lib/env.js";

let server: Server | undefined;
afterEach(() => {
  server?.close();
  vi.restoreAllMocks();
});

type Seen = { url: string; headers: Record<string, unknown>; body: any };
async function standIn(status: number | number[], answer: unknown) {
  const statuses = [status].flat(); // one per request, the last one repeats
  const seen: Seen[] = [];
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c)).on("end", () => {
      seen.push({ url: req.url!, headers: req.headers, body: JSON.parse(raw) });
      res.writeHead(statuses[Math.min(seen.length, statuses.length) - 1]!, { "Content-Type": "application/json" }).end(JSON.stringify(answer));
    });
  });
  await new Promise<void>((done) => server!.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const ai = makeAi(loadEnv({ AI_PROVIDER: "gemini", AI_MODEL: "some-model", AI_API_KEY: "secret-key", AI_BASE_URL: base }), [1, 1, 1])!;
  return { ai, seen };
}
const done = (text: string) => ({
  status: "completed",
  steps: [{ type: "thought", content: [{ type: "text", text: "hm" }] }, { type: "model_output", content: [{ type: "text", text }] }],
});
const schema = z.strictObject({ ok: z.boolean() });
const ask = { rules: "our rules", task: "our task", schema };

describe("Gemini", () => {
  it("sends the file as its own part, the rules separately and the key only in a header", async () => {
    const { ai, seen } = await standIn(200, done('{"ok":true}'));
    expect(await ai({ ...ask, files: [{ mime: "application/pdf", data: Buffer.from("%PDF") }] })).toEqual({ ok: true });
    const [{ url, headers, body }] = seen as [Seen];
    expect(url).toBe("/v1beta/interactions");
    expect(headers["x-goog-api-key"]).toBe("secret-key");
    expect(JSON.stringify(body)).not.toContain("secret-key");
    expect(body).toMatchObject({ model: "some-model", system_instruction: "our rules", store: false });
    expect(body.input[1]).toEqual({ type: "document", mime_type: "application/pdf", data: "JVBERg==", resolution: "high" });
    expect(body.input.at(-1)).toEqual({ type: "text", text: "our task" });
    expect(body.response_format).toMatchObject({ mime_type: "application/json", schema: { type: "object", required: ["ok"] } });
  });

  it("sends photos as images", async () => {
    const { ai, seen } = await standIn(200, done('{"ok":true}'));
    await ai({ ...ask, files: [{ mime: "image/png", data: Buffer.from("x") }] });
    expect(seen[0]!.body.input[1]).toMatchObject({ type: "image", mime_type: "image/png" });
  });

  it.each([
    ["over quota", 429, { error: { message: "secret paper text" } }, "down", "HTTP 429"],
    ["cut off", 200, { ...done('{"ok":'), status: "incomplete" }, "bad-answer", "status incomplete"],
    ["not JSON", 200, done("Sure, here you go!"), "bad-answer", "not JSON"],
    ["empty", 200, { status: "completed" }, "bad-answer", "not JSON"],
    ["another shape", 200, [], "bad-answer", "unknown response shape"],
  ])("%s becomes an AiError that repeats nothing from the answer", async (_name, status, answer, kind, message) => {
    const { ai } = await standIn(status, answer);
    await expect(ai(ask)).rejects.toMatchObject({ kind, message });
  });

  it("an overloaded provider is asked again, the same way", async () => {
    const { ai, seen } = await standIn([503, 503, 200], done('{"ok":true}'));
    expect(await ai(ask)).toEqual({ ok: true });
    expect(seen).toHaveLength(3);
    expect(seen[2]!.body).toEqual(seen[0]!.body);
  });

  it.each([
    ["always overloaded", 503, 4],
    ["over quota", 429, 1],
  ])("gives up when it is %s", async (_name, status, requests) => {
    const { ai, seen } = await standIn(status, {});
    await expect(ai(ask)).rejects.toMatchObject({ kind: "down", message: `HTTP ${status}` });
    expect(seen).toHaveLength(requests);
  });

  it("an unreachable provider is 'down'", async () => {
    const { ai } = await standIn(200, {});
    await new Promise((r) => server!.close(r));
    await expect(ai(ask)).rejects.toMatchObject({ kind: "down" });
  });
});

describe("settings", () => {
  it("is off without all three, or with a provider we don't know", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const all = { AI_PROVIDER: "gemini", AI_MODEL: "m", AI_API_KEY: "k" };
    expect(makeAi(loadEnv(all))).toBeTypeOf("function");
    for (const key of Object.keys(all)) expect(makeAi(loadEnv({ ...all, [key]: "" }))).toBeNull();
    expect(makeAi(loadEnv({ ...all, AI_PROVIDER: "constructor" }))).toBeNull();
  });

  it("a bad extra is ignored by name only, a bad basic setting still stops the app", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const env = loadEnv({ AI_DAILY_CAP: "lots", ADMIN_TOKEN: "hunter2" });
    expect([env.AI_DAILY_CAP, env.ADMIN_TOKEN]).toEqual([100, undefined]);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("hunter2");
    expect(() => loadEnv({ PORT: "abc" })).toThrow(/PORT/);
  });

  it("keeps limits out of the schema it sends", () => {
    const s = z.strictObject({ a: z.array(z.string().min(1).max(5)).max(3), b: z.number().min(0).max(1) });
    expect(providerSchema(s)).toEqual({
      type: "object",
      properties: { a: { type: "array", items: { type: "string" } }, b: { type: "number", minimum: 0, maximum: 1 } },
      required: ["a", "b"],
      additionalProperties: false,
    });
  });
});
