// Is this really a PDF or a photo, and is it small enough? Looks only at the bytes:
// the name and the type the browser sent are never trusted.
//
// Pages are counted here instead of with a PDF library: uploads are hostile input, the
// server has 256 MB, and all we need is a number. Unpacking is capped, so a tiny
// file that swells to gigabytes is turned away.

import { inflateSync } from "node:zlib";
import { fileTypeFromBuffer } from "file-type";
import { UPLOAD_MAX_BYTES, UPLOAD_MAX_PAGES, UPLOAD_MIMES, type UploadMime } from "../../shared/upload.js";

export type FileCheck =
  | { ok: true; mime: UploadMime; pages: number }
  | { ok: false; reason: "too-big" | "wrong-type" | "too-many-pages" | "locked" | "unreadable" };

export async function checkFile(data: Buffer): Promise<FileCheck> {
  if (data.length > UPLOAD_MAX_BYTES) return { ok: false, reason: "too-big" };
  const type = await fileTypeFromBuffer(data);
  const mime = UPLOAD_MIMES.find((m) => m === type?.mime);
  if (!mime) return { ok: false, reason: "wrong-type" };
  if (mime !== "application/pdf") return { ok: true, mime, pages: 1 };

  const pdf = scanPdf(data);
  if (pdf === "locked" || pdf === "unreadable") return { ok: false, reason: pdf };
  if (pdf > UPLOAD_MAX_PAGES) return { ok: false, reason: "too-many-pages" };
  return { ok: true, mime, pages: pdf };
}

const UNPACKED_MAX = 4 * 1024 * 1024; // one object stream
const UNPACKED_TOTAL_MAX = 16 * 1024 * 1024;
const STREAM_DICT_MAX = 2048; // longest dictionary we expect in front of an object stream
const PAGES_DICT_MAX = 400; // how far /Count may be from /Type /Pages

// One process serves everyone, so a file must never be slow to check. Every search below
// looks at a short piece of text or moves on from the last one, and these numbers, far
// above what 12 pages need, stop files that repeat the same words a million times.
const PAGE_WORDS_MAX = 1000;
const OBJECT_STREAMS_MAX = 400;
const STREAM_INDEX_MAX = 100_000; // characters of "number offset" pairs

const PAGE_WORD = /\/Type\s*\/Page(s?)(?![A-Za-z])/g;
const COUNT = /\/Count\s+(\d{1,9})/g;

/** Number of pages, or why there is no number. */
export function scanPdf(data: Buffer): number | "locked" | "unreadable" {
  const raw = data.toString("latin1");
  if (/\/Encrypt\s*(?:\d+\s+\d+\s+R|<<)/.test(raw)) return "locked";

  // By object number: an edited PDF keeps the old copy of a page it changed.
  const pages = new Set<string>();
  // The total the file claims for itself. The higher of the two counts.
  let claimed = 0;
  let words = 0;
  /** False when the text is not worth reading on. */
  const look = (text: string, objectAt: (index: number) => string): boolean => {
    for (const m of text.matchAll(PAGE_WORD)) {
      if (++words > PAGE_WORDS_MAX) return false;
      if (!m[1]) {
        pages.add(objectAt(m.index));
        continue;
      }
      const around = text.slice(Math.max(0, m.index - PAGES_DICT_MAX), m.index + PAGES_DICT_MAX);
      for (const c of around.matchAll(COUNT)) claimed = Math.max(claimed, Number(c[1]));
    }
    return true;
  };

  if (!look(raw, (index) => objectNumber(raw, index) ?? `at ${index}`)) return "unreadable";

  // Newer PDFs keep their page objects inside compressed "object streams".
  let unpacked = 0;
  let streams = 0;
  let end = 0; // where the last stream ended
  for (const m of raw.matchAll(/\/ObjStm(?![A-Za-z])/g)) {
    if (++streams > OBJECT_STREAMS_MAX) return "unreadable";
    if (m.index < end) continue; // inside the last one's data
    const ahead = raw.slice(m.index, m.index + STREAM_DICT_MAX).indexOf("stream");
    if (ahead < 0) continue;
    const start = m.index + ahead;
    const before = raw.slice(Math.max(0, m.index - STREAM_DICT_MAX), m.index);
    const dict = before.slice(Math.max(0, before.lastIndexOf("obj"))) + raw.slice(m.index, start);
    if (!dict.includes("/Filter")) continue; // not packed: already counted above
    const body = start + (raw.startsWith("\r\n", start + 6) ? 8 : 7);
    end = raw.indexOf("endstream", body);
    if (end < 0) return "unreadable";
    let text: string;
    try {
      text = inflateSync(data.subarray(body, end), { maxOutputLength: UNPACKED_MAX }).toString("latin1");
    } catch {
      return "unreadable"; // damaged, packed some other way, or a zip bomb
    }
    unpacked += text.length;
    if (unpacked > UNPACKED_TOTAL_MAX) return "unreadable";

    // It starts with "number offset" pairs; the objects themselves begin at /First.
    const first = Number(/\/First\s+(\d{1,9})/.exec(dict)?.[1] ?? 0);
    if (first > STREAM_INDEX_MAX) return "unreadable";
    const index = (text.slice(0, first).match(/\d+/g) ?? []).map(Number);
    const readable = look(text, (at) => {
      let number = `${m.index}:${at}`;
      for (let i = 0; i + 1 < index.length && index[i + 1]! + first <= at; i += 2) number = String(index[i]);
      return number;
    });
    if (!readable) return "unreadable";
  }

  const total = Math.max(pages.size, claimed);
  return total > 0 ? total : "unreadable";
}

/** The "12" of the closest "12 0 obj" in front of a place in the file. */
function objectNumber(raw: string, index: number): string | undefined {
  const head = raw.slice(Math.max(0, index - STREAM_DICT_MAX), index);
  for (let at = head.lastIndexOf("obj"); at > 0; at = head.lastIndexOf("obj", at - 1)) {
    const number = /(\d{1,10})\s{1,4}\d{1,5}\s{1,4}$/.exec(head.slice(Math.max(0, at - 24), at))?.[1];
    if (number) return number;
  }
  return undefined;
}
