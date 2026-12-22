// Night paper, coloured surfaces: a lime, sky, pink, violet or green surface looks the same by day
// and by night. Only the paper and the slips go dark. Without this, text inside such a surface
// takes the night ink (light) and vanishes on lime, and "white" text on violet becomes the dark slip
// colour.
//
// How: for every CSS rule that paints one of those colours as its background, this adds the rule's
// selector to one extra rule (per file and per @media) that sets the day values of every token
// night paper changes. Custom properties set on an element reach everything inside it, so
// the surface and what sits on it read as day. Day paper is unchanged: these are its own values.
//
// The day values are read from tokens.css, so there is one list to keep.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { AtRule, Plugin, Root, Rule } from "postcss";

const TOKENS = fileURLToPath(new URL("../src/styles/tokens.css", import.meta.url));

/** The surface colours that keep day ink. */
export const DAY_SURFACES = ["lime", "sky", "pink", "violet", "green-stamp"];

const BRIGHT = new RegExp(`^var\\(--(${DAY_SURFACES.join("|")})\\)(\\s|$)`);

/** Declarations of one block of tokens.css, comments left out. */
function block(css: string, head: RegExp, what: string) {
  const body = head.exec(css)?.[1];
  if (!body) throw new Error(`day-surfaces: no ${what} block in tokens.css`);
  return [...body.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[\w-]+|color-scheme)\s*:\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()] as [string, string]);
}

/**
 * The day values of the tokens night paper changes (and color-scheme), from tokens.css. Only those:
 * layout tokens such as --badge-clear are set lower down the page (the nav bar raises it), and a
 * copy here would put them back.
 */
export function dayTokens(css = readFileSync(TOKENS, "utf8")): [string, string][] {
  const day = block(css, /:root,\s*\.dq-day\s*\{([^}]*)\}/, "`:root, .dq-day`");
  const night = new Set(block(css, /:root\[data-theme="dark"\]\s*\{([^}]*)\}/, '`:root[data-theme="dark"]`').map(([name]) => name));
  return day.filter(([name]) => night.has(name));
}

/** Selectors whose rule paints a day surface, grouped by the @-rules around them. */
function collect(root: Root) {
  const groups = new Map<string, { chain: AtRule[]; selectors: string[]; source: Rule["source"] }>();
  root.walkRules((rule: Rule) => {
    if (rule.parent?.type === "atrule" && /keyframes$/.test((rule.parent as AtRule).name)) return;
    const paints = rule.nodes.some((n) => n.type === "decl" && /^background(-color)?$/.test(n.prop) && BRIGHT.test(n.value.trim()));
    if (!paints) return;
    const chain: AtRule[] = [];
    for (let at = rule.parent; at && at.type !== "root"; at = at.parent) {
      if (at.type === "atrule") chain.unshift(at as AtRule);
    }
    const key = chain.map((a) => `@${a.name} ${a.params}`).join(" ");
    const group = groups.get(key) ?? { chain, selectors: [], source: rule.source };
    group.selectors.push(...rule.selectors);
    groups.set(key, group);
  });
  return groups;
}

export function daySurfaces(): Plugin {
  const tokens = dayTokens();
  return {
    postcssPlugin: "dq-day-surfaces",
    Once(root, { Rule: R, AtRule: A, Declaration: D }) {
      const file = root.source?.input.file ?? "";
      if (file.endsWith("tokens.css")) return;
      for (const { chain, selectors, source } of collect(root).values()) {
        // The source of a real rule, so Vite's url() pass knows which file these came from.
        const rule = new R({ selector: [...new Set(selectors)].join(",\n"), source });
        for (const [prop, value] of tokens) rule.append(new D({ prop, value, source }));
        let node: Rule | AtRule = rule;
        for (const at of [...chain].reverse()) {
          const wrap = new A({ name: at.name, params: at.params, source });
          wrap.append(node);
          node = wrap;
        }
        root.append(node);
      }
    },
  };
}
daySurfaces.postcss = true as const;
