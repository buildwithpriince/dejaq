// Finds what several askings of one question have in common, so the PC landing can
// line them up on it: "Draw the AVL tree for…" and "Create an AVL tree from…"
// share "AVL tree".

const SMALL = new Set("a an and the of to in on for from with by is are it its this that what how using use any each".split(" "));

const clean = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}+#]/gu, "");

/** The longest run of words that is in every text, cleaned. Empty if they only share filler words. */
export function sharedWords(texts: string[]): string[] {
  const [first, ...others] = texts.map((t) => t.split(/\s+/).map(clean));
  if (!first || others.length === 0) return [];
  const has = (words: string[], run: string[]) =>
    words.some((_, i) => i + run.length <= words.length && run.every((w, k) => w !== "" && words[i + k] === w));

  let best: string[] = [];
  for (let i = 0; i < first.length; i++) {
    for (let n = best.length + 1; i + n <= first.length; n++) {
      const run = first.slice(i, i + n);
      if (!others.every((o) => has(o, run))) break;
      // a run starts and ends with a word that means something
      if (!SMALL.has(run[0]!) && !SMALL.has(run.at(-1)!)) best = run;
    }
  }
  return best;
}

/** Splits a text around the shared words: [before, the words as written, after]. */
export function splitAt(text: string, run: string[]): [string, string, string] {
  const words = text.split(/\s+/);
  const at = run.length
    ? words.findIndex((_, i) => i + run.length <= words.length && run.every((w, k) => clean(words[i + k]!) === w))
    : -1;
  if (at < 0) return ["", words.slice(0, 2).join(" "), words.slice(2).join(" ")];
  // punctuation after the words ("AVL tree: 21…") belongs to the rest of the sentence
  const shared = words.slice(at, at + run.length).join(" ");
  const tail = /[.,:;?!]+$/.exec(shared)?.[0] ?? "";
  const after = words.slice(at + run.length).join(" ");
  return [words.slice(0, at).join(" "), shared.slice(0, shared.length - tail.length), tail ? `${tail} ${after}` : after];
}
