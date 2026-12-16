// Blocks offensive aliases (SPEC §4). Server only, so the list never ships to a browser.
// It can't catch everything: squad members can also report an alias (Phase 6).

// Matched anywhere in the alias. Only words that don't sit inside ordinary words
// or Indian names ("nigam", "nazia", "randive" must stay usable).
const ANYWHERE = [
  "fuck", "bitch", "cunt", "nigger", "nigga", "faggot", "retard", "whore", "slut", "pussy",
  "penis", "vagina", "porn", "rapist", "hitler", "asshole", "motherf", "wanker", "dickhead", "tranny",
  "chutiy", "chutia", "madarchod", "madarchud", "bhenchod", "behenchod", "benchod", "bhosdi", "bhosad",
  "gaandu", "lavde", "lavda", "lawda", "lodu", "randwa", "jhaatu",
];

// Matched only as a whole part of the alias: they are harmless inside longer words
// ("class", "peacock", "grape").
const WHOLE = new Set([
  "ass", "arse", "cock", "dick", "cum", "tit", "tits", "sex", "anal", "rape", "nazi", "fag", "coon", "kike",
  "spic", "chink", "paki", "fuk", "fck", "homo", "boob", "boobs", "hoe", "kkk",
  "gand", "gaand", "gandu", "lund", "lauda", "loda", "chut", "choot", "chod", "randi", "harami", "kutiya",
  "bkl", "bsdk", "bhangi", "chamar", "chinki", "katua", "jhant",
]);

const SWAPS: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a" };
const unswap = (s: string) => s.replace(/[013457@]/g, (c) => SWAPS[c]!);

/** True when the alias is fine to show to other students. */
export function aliasIsClean(alias: string): boolean {
  const lower = alias.toLowerCase();
  const flat = unswap(lower.replaceAll("_", ""));
  if (ANYWHERE.some((w) => flat.includes(w))) return false;
  // "lund_07" and "lund07": the number at the end isn't part of the word.
  const parts = [...lower.split("_"), lower.replaceAll("_", "")];
  return !parts.some((p) => WHOLE.has(unswap(p)) || WHOLE.has(unswap(p.replace(/\d+$/, ""))));
}
