import { describe, expect, it } from "vitest";
import { sharedWords, splitAt } from "../src/pages/home/sharedWords";

const AVL = [
  "Draw the AVL tree for the following entries: 35, 50, 40.",
  "Create an AVL tree from the following sequence of numbers: 50, 20.",
  "Construct AVL tree: 21, 26, 30 (show every step).",
];

describe("sharedWords", () => {
  it("finds the longest run of words that every asking has", () => {
    expect(sharedWords(AVL)).toEqual(["avl", "tree"]);
  });

  it("doesn't count filler words", () => {
    expect(sharedWords(["Sort the list", "Reverse the queue"])).toEqual([]);
  });

  it("needs at least two texts", () => {
    expect(sharedWords(["Sort the list"])).toEqual([]);
    expect(sharedWords([])).toEqual([]);
  });
});

describe("splitAt", () => {
  it("keeps the original spelling and gives punctuation to the rest", () => {
    const words = sharedWords(AVL);
    expect(AVL.map((t) => splitAt(t, words))).toEqual([
      ["Draw the", "AVL tree", "for the following entries: 35, 50, 40."],
      ["Create an", "AVL tree", "from the following sequence of numbers: 50, 20."],
      ["Construct", "AVL tree", ": 21, 26, 30 (show every step)."],
    ]);
  });

  it("falls back to the first words when nothing is shared", () => {
    expect(splitAt("Sort the list now", [])).toEqual(["", "Sort the", "list now"]);
  });
});
