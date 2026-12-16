import { describe, expect, it } from "vitest";
import { aliasIsClean } from "../server/lib/aliasFilter.js";
import { networkHasher, networkPrefix } from "../server/lib/network.js";
import { ALIAS, aliasPairs, rollAlias, rollAliases } from "../shared/alias.js";

describe("the alias dice", () => {
  it("only lands on aliases that fit the rules and pass the filter", () => {
    const pairs = aliasPairs();
    expect(pairs.length).toBeGreaterThan(100);
    for (const pair of pairs) {
      for (const n of [10, 69, 99]) {
        const alias = `${pair}_${n}`;
        expect(alias).toMatch(ALIAS);
        expect(aliasIsClean(alias), alias).toBe(true);
      }
    }
    expect(rollAlias(() => 0)).toMatch(/^[a-z_]+_10$/);
    expect(rollAlias(() => 0.999999)).toMatch(/^[a-z_]+_99$/);
  });

  it("gives different ones to steal", () => {
    expect(new Set(rollAliases(5)).size).toBe(5);
  });
});

describe("the alias filter", () => {
  it("blocks offensive words through swaps, underscores and numbers", () => {
    for (const bad of ["fuck_this", "FuCk", "f_u_c_k", "5lut", "b1tch_99", "ch00tiya_ch0d", "Madarch0d", "ass", "a55", "big_ass_07", "randi07", "n4zi"]) {
      expect(aliasIsClean(bad), bad).toBe(false);
    }
  });

  it("leaves ordinary words and names alone", () => {
    for (const ok of ["class_topper", "Nigam_07", "nazia_k", "peacock", "grape_soda", "Randive", "assassin", "cocktail", "Dikshit", "Gandhi_fan", "Sussex", "analysis_king"]) {
      expect(aliasIsClean(ok), ok).toBe(true);
    }
  });
});

describe("network prefix", () => {
  it("keeps a /24 for IPv4 and a /56 for IPv6", () => {
    expect(networkPrefix("203.0.113.9")).toBe("203.0.113");
    expect(networkPrefix("::ffff:203.0.113.200")).toBe("203.0.113");
    expect(networkPrefix("2401:4900:1c2a:11ff:1:2:3:4")).toBe(networkPrefix("2401:4900:1c2a:1100::9"));
    expect(networkPrefix("2401:4900:1c2a:1200::9")).not.toBe(networkPrefix("2401:4900:1c2a:1100::9"));
    expect(networkPrefix("nonsense")).toBe("unknown");
  });

  it("depends on the salt and never shows the address", () => {
    const [a, b] = [networkHasher(Buffer.alloc(32, 1)), networkHasher(Buffer.alloc(32, 2))];
    expect(a("203.0.113.9")).toBe(a("203.0.113.77"));
    expect(a("203.0.113.9")).not.toBe(b("203.0.113.9"));
    expect(a("203.0.113.9")).toMatch(/^[0-9a-f]{64}$/);
  });
});
