import postcss from "postcss";
import { describe, expect, it } from "vitest";
import { dayTokens, daySurfaces } from "../vite-plugins/day-surfaces";

const run = async (css: string, from = "/src/x.module.css") => (await postcss([daySurfaces()]).process(css, { from })).css;

describe("day surfaces (night paper)", () => {
  it("takes the day value of every token night paper changes, and nothing else", () => {
    const tokens = new Map(dayTokens());
    expect(tokens.get("--paper")).toBe("#ece9e1");
    expect(tokens.get("--ink")).toBe("#121212");
    expect(tokens.get("--white")).toBe("#ffffff");
    expect(tokens.get("color-scheme")).toBe("light");
    // Layout tokens are raised lower down the page (the nav bar sets a bigger --badge-clear).
    for (const layout of ["--badge-clear", "--gutter", "--page-max", "--font-display", "--on-fill"]) expect(tokens.has(layout)).toBe(false);
  });

  it("gives a lime, sky, pink, violet or green surface the day tokens, inside its own @media", async () => {
    const out = await run(`.a { background: var(--lime); }
@media screen and (min-width: 1024px) { .b, .c:hover { background-color: var(--violet); } }
.d { background: var(--white); }
@keyframes k { to { background: var(--pink); } }`);
    expect(out).toMatch(/\n\.a \{[^}]*--paper: #ece9e1;[^}]*--ink: #121212;/);
    expect(out).toMatch(/@media screen and \(min-width: 1024px\) \{\s*\.b,\s*\.c:hover \{[^}]*--white: #ffffff;/);
    expect(out).not.toMatch(/\.d,|\.d \{[^}]*--paper/);
    expect(out).not.toMatch(/to,|\nto \{[^}]*--paper/);
  });

  it("leaves tokens.css and files without coloured surfaces alone", async () => {
    const css = ".a { background: var(--lime); }";
    expect(await run(css, "/src/styles/tokens.css")).toBe(css);
    expect(await run(".a { background: var(--paper); color: var(--ink); }")).toBe(".a { background: var(--paper); color: var(--ink); }");
  });
});
