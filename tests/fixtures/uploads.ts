// Files to upload and a stand-in for the AI.

import { deflateSync } from "node:zlib";
import type { Ai, AiRequest } from "../../server/lib/ai.js";

/** A small valid PDF with one line of text per page. */
export function pdf(lines: string[] = ["Data Structures, End Semester Examination 2022"]): Buffer {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${lines.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] /Count ${lines.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...lines.flatMap((line, i) => {
      const body = `BT /F1 12 Tf 40 780 Td (${line.replace(/[()\\]/g, "\\$&")}) Tj ET`;
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
        `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
      ];
    }),
  ];
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return offset;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** A PDF 1.5 whose page objects sit in compressed object streams, like most modern exports. */
export function packedPdf(pages: number, opts: { bomb?: boolean } = {}): Buffer {
  const stream = (objects: [number, string][]) => {
    const body = objects.map(([, o]) => o).join(" ");
    let at = 0;
    const index = objects.map(([n, o]) => {
      const pair = `${n} ${at}`;
      at += o.length + 1;
      return pair;
    });
    const first = index.join(" ") + " ";
    const data = deflateSync(Buffer.from(first + body + (opts.bomb ? " ".repeat(50 * 1024 * 1024) : "")));
    const dict = `<< /Type /ObjStm /N ${objects.length} /First ${first.length} /Filter /FlateDecode /Length ${data.length} >>`;
    return Buffer.concat([Buffer.from(`${dict}\nstream\r\n`), data, Buffer.from("\nendstream\nendobj\n")]);
  };
  const ids = Array.from({ length: pages }, (_, i) => 10 + i);
  return Buffer.concat([
    Buffer.from("%PDF-1.5\n1 0 obj\n"),
    stream([[2, "<< /Type /Catalog /Pages 3 0 R >>"], [3, `<< /Type /Pages /Count ${pages} /Kids [${ids.map((i) => `${i} 0 R`).join(" ")}] >>`]]),
    Buffer.from("5 0 obj\n"),
    stream(ids.map((i) => [i, "<< /Type /Page /Parent 3 0 R >>"])),
    Buffer.from("%%EOF\n"),
  ]);
}

/** 1×1 PNG. */
export const png = () =>
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

/** The first bytes of every Windows program. */
export const exe = () => Buffer.concat([Buffer.from("MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff", "latin1"), Buffer.alloc(4000)]);

const q = (number: string, text: string, marks: number, choice = "") => ({ number, text, marks, style: "theory", choice, hasFigure: false });

/** What a good reading of a 20-mark DS paper looks like: 5 + (5 OR 5) + 10. */
export const reading = () => ({
  isQuestionPaper: true,
  subject: "ds",
  year: 2022,
  session: "endsem",
  maxMarks: 20,
  choices: [{ id: "or1", attempt: 1 }],
  questions: [
    q("1(a)", "Explain AVL tree rotations.", 5),
    q("1(b)", "Explain quick sort.", 5, "or1"),
    q("1(b) OR", "Explain merge sort.", 5, "or1"),
    q("2", "Explain how a linked list can hold a graph.", 10),
  ],
});

export const topics = () => ({
  matches: [
    { id: "q1", topics: [{ topic: "AVL trees", confidence: 0.97 }] },
    { id: "q2", topics: [{ topic: "Quick sort", confidence: 0.95 }, { topic: "Merge sort", confidence: 0.1 }] },
    { id: "q3", topics: [{ topic: "Merge sort", confidence: 0.96 }] },
    // a near-tie: the student has to pick
    { id: "q4", topics: [{ topic: "Graph terminology and representation", confidence: 0.8 }, { topic: "Applications of linked lists", confidence: 0.75 }] },
  ],
});

type Answers = { paper?: () => unknown; topics?: () => unknown; heading?: () => unknown };

/** Answers like a provider would, and remembers what it was asked. */
export function fakeAi(answers: Answers = {}): Ai & { requests: AiRequest[] } {
  const requests: AiRequest[] = [];
  const ai = async (req: AiRequest) => {
    requests.push(req);
    if (!req.files) return (answers.topics ?? topics)();
    if (req.task.startsWith("Look only at the heading")) {
      return (answers.heading ?? (() => ({ isQuestionPaper: true, subject: "cm", year: 2021 })))();
    }
    return (answers.paper ?? reading)();
  };
  return Object.assign(ai, { requests });
}

/** A JPEG of this size, as far as its headers say, with a camera's note about the place in it. */
export function jpeg(opts: { width?: number; height?: number; seed?: string } = {}): Buffer {
  const { width = 1000, height = 1400, seed = "" } = opts;
  const part = (marker: number, body: Buffer) => {
    const head = Buffer.from([0xff, marker, 0, 0]);
    head.writeUInt16BE(body.length + 2, 2);
    return Buffer.concat([head, body]);
  };
  const size = Buffer.from([8, 0, 0, 0, 0, 1, 1, 0x11, 0]);
  size.writeUInt16BE(height, 1);
  size.writeUInt16BE(width, 3);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    part(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1")),
    part(0xe1, Buffer.from("Exif\0\0GPS 22.3N 73.1E")),
    part(0xc0, size),
    part(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
    Buffer.from(`pixels${seed}`),
    Buffer.from([0xff, 0xd9]),
  ]);
}
