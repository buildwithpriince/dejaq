import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CSP_META_POLICY, cspMeta } from "../vite-plugins/csp-meta";

const directives = (policy: string) =>
  new Map(
    policy
      .split(";")
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const [name, ...values] = d.split(/\s+/);
        return [name!, values] as const;
      }),
  );

describe("CSP meta plugin", () => {
  it("matches the policy tested in docs/BUILD-PROMPTS.md exactly", () => {
    const doc = readFileSync("docs/BUILD-PROMPTS.md", "utf8");
    const documented = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(doc)?.[1];
    expect(documented).toBeDefined();
    expect(CSP_META_POLICY).toBe(documented);
  });

  it("allows nothing inline except the three badge hashes", () => {
    const d = directives(CSP_META_POLICY);
    expect(d.get("default-src")).toEqual(["'self'"]);
    expect(d.get("connect-src")).toEqual(["'self'"]);
    expect(d.get("object-src")).toEqual(["'none'"]);
    for (const [name, values] of d) {
      expect(values, name).not.toContain("'unsafe-inline'");
      expect(values, name).not.toContain("'unsafe-eval'");
      expect(values.some((v) => v.startsWith("http") || v === "*" || v === "https:"), name).toBe(false);
    }
    const hashes = CSP_META_POLICY.match(/'sha256-[A-Za-z0-9+/]{43}='/g) ?? [];
    expect(new Set(hashes).size).toBe(3);
  });

  it("is build-only and prepends the meta tag to <head>", () => {
    const plugin = cspMeta();
    expect(plugin.apply).toBe("build");
    const hook = plugin.transformIndexHtml as { order: string; handler: () => unknown };
    expect(hook.order).toBe("post");
    expect(hook.handler()).toEqual([
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: CSP_META_POLICY },
        injectTo: "head-prepend",
      },
    ]);
  });
});
