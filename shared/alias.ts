// Aliases: the rules both sides check, and the dice (SPEC §4). The list of blocked
// words is server-only (server/lib/aliasFilter.ts).

export const ALIAS_MIN = 3;
export const ALIAS_MAX = 20;
export const ALIAS = /^[A-Za-z0-9_]{3,20}$/;

export const ADJECTIVES = [
  "lowkey", "sleepy", "chaotic", "quiet", "midnight", "caffeinated", "certified",
  "unbothered", "lofi", "silent", "rent_free", "speedrun",
] as const;
export const NOUNS = [
  "topper", "owl", "coder", "backbencher", "panda", "samosa", "chai", "menace",
  "legend", "nerd", "goblin", "mango",
] as const;

// Some pairs are too long ("caffeinated_backbencher_42" is 26 characters), so the
// dice only holds the ones that fit with "_" + two digits at the end.
const PAIRS = ADJECTIVES.flatMap((a) => NOUNS.map((n) => `${a}_${n}`)).filter((p) => p.length + 3 <= ALIAS_MAX);

/** A random alias: adjective_noun_10–99. */
export function rollAlias(random: () => number = Math.random): string {
  const pair = PAIRS[Math.floor(random() * PAIRS.length)]!;
  return `${pair}_${10 + Math.floor(random() * 90)}`;
}

/** `count` different aliases to pick from. */
export function rollAliases(count: number, random: () => number = Math.random): string[] {
  const out = new Set<string>();
  while (out.size < count) out.add(rollAlias(random));
  return [...out];
}

/** Every pair the dice can land on (for tests). */
export const aliasPairs = () => [...PAIRS];
