// Stands in for Gemini in the browser tests (e2e/server.env points AI_BASE_URL here).
// Playwright starts it. It answers every upload with the same 70-mark DS paper, and
// every syllabus with the same topics.
import { createServer } from "node:http";

const DELAY_MS = 1500; // long enough to see the "reading it" screen

const q = (number, text, marks, topic, choice = "", second) => ({ number, text, marks, topic, choice, second });
const QUESTIONS = [
  q("1(a)", "Define a data structure. Explain the difference between linear and non-linear data structures.", 5, "Data structure basics and operations"),
  q("1(b)", "Write an algorithm to evaluate a postfix expression using a stack.", 5, "Applications of stacks", "", "Expression conversion (infix, prefix, postfix)"),
  q("1(c)", "Explain how a circular queue avoids the wasted space of a linear queue.", 5, "Circular queues"),
  q("2(a)", "Construct an AVL tree for 21, 26, 30, 9, 4, 14, 28. Show every rotation.", 10, "AVL trees", "or1"),
  q("2(a) OR", "Construct a B-tree of order 3 for 21, 26, 30, 9, 4, 14, 28.", 10, "B-trees and B+ trees", "or1"),
  q("2(b)", "Represent the given graph with an adjacency matrix and an adjacency list.", 10, "Graph terminology and representation"),
  q("3(a)", "Trace quick sort on 38, 27, 43, 3, 9, 82, 10.", 7, "Quick sort"),
  q("3(b)", "Trace radix sort on 170, 45, 75, 90, 802, 24, 2, 66.", 8, "Radix sort"),
  q("4(a)", "What is a collision? Explain linear probing and chaining with an example.", 10, "Collision resolution"),
  q("4(b)", "Store the employee records of a factory so that they can be found by name and by number.", 10, "Indexing and multi-key access", "", "Hash tables and hash functions"),
];

const paper = {
  isQuestionPaper: true,
  subject: "ds",
  year: 2021,
  session: "endsem",
  maxMarks: 70,
  choices: [{ id: "or1", attempt: 1 }],
  questions: QUESTIONS.map(({ number, text, marks, choice }) => ({ number, text, marks, choice, style: "theory", hasFigure: false })),
};
const matches = {
  matches: QUESTIONS.map(({ topic, second }, i) => ({
    id: `q${i + 1}`,
    topics: second ? [{ topic, confidence: 0.62 }, { topic: second, confidence: 0.58 }] : [{ topic, confidence: 0.96 }],
  })),
};
// What a student's syllabus is turned into (e2e/own.spec.ts): the topics the questions above are about.
const syllabus = {
  units: [
    { name: "Linear structures", topics: ["Data structure basics and operations", "Applications of stacks", "Expression conversion (infix, prefix, postfix)", "Circular queues"] },
    { name: "Trees and graphs", topics: ["AVL trees", "B-trees and B+ trees", "Graph terminology and representation"] },
    { name: "Sorting and searching", topics: ["Quick sort", "Radix sort", "Collision resolution", "Indexing and multi-key access", "Hash tables and hash functions", "Threaded binary trees"] },
  ],
};
const heading = { isQuestionPaper: true, subject: "cm", year: 2019 };

createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const send = (status, body) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    if (req.method === "GET") return send(200, { ok: true }); // "are you up?"
    if (!raw) return send(400, {});
    const { input } = JSON.parse(raw);
    const file = input.find((part) => part.type === "document" || part.type === "image");
    const task = input.at(-1).text;
    const own = task.includes("the subject named in the data block"); // a subject a student added
    const answer = task.startsWith("Turn the syllabus") ? syllabus : own ? { ...paper, subject: "match" } : !file ? matches : task.startsWith("Look only at the heading") ? heading : paper;
    setTimeout(() => send(200, { status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify(answer) }] }] }), DELAY_MS);
  });
}).listen(Number(process.env.FAKE_AI_PORT ?? 3101), "127.0.0.1");
