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

const PAGE = /\/Type\s*\/Page(?![A-Za-z])/g;
const PAGES_COUNT =
  /\/Type\s*\/Pages(?![A-Za-z])[^]{0,400}?\/Count\s+(\d{1,9})|\/Count\s+(\d{1,9})[^]{0,400}?\/Type\s*\/Pages(?![A-Za-z])/g;

/** Number of pages, or why there is no number. */
export function scanPdf(data: Buffer): number | "locked" | "unreadable" {
  const raw = data.toString("latin1");
  if (/\/Encrypt\s*(?:\d+\s+\d+\s+R|<<)/.test(raw)) return "locked";

  // By object number: an edited PDF keeps the old copy of a page it changed.
  const pages = new Set<string>();
  // The total the file claims for itself. The higher of the two counts.
  let claimed = 0;
  const look = (text: string, objectAt: (index: number) => string) => {
    for (const m of text.matchAll(PAGE)) pages.add(objectAt(m.index));
    for (const m of text.matchAll(PAGES_COUNT)) claimed = Math.max(claimed, Number(m[1] ?? m[2]));
  };

  look(raw, (index) => {
    const head = raw.slice(Math.max(0, index - STREAM_DICT_MAX), index);
    return [...head.matchAll(/(\d+)\s+\d+\s+obj\b/g)].at(-1)?.[1] ?? `at ${index}`;
  });

  // Newer PDFs keep their page objects inside compressed "object streams".
  let unpacked = 0;
  for (const m of raw.matchAll(/\/ObjStm(?![A-Za-z])/g)) {
    const start = raw.indexOf("stream", m.index);
    if (start < 0 || start - m.index > STREAM_DICT_MAX) continue;
    const dict = raw.slice(Math.max(raw.lastIndexOf("obj", m.index), m.index - STREAM_DICT_MAX, 0), start);
    if (!dict.includes("/Filter")) continue; // not packed: already counted above
    const body = start + (raw.startsWith("\r\n", start + 6) ? 8 : 7);
    const end = raw.indexOf("endstream", body);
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
    const first = Number(/\/First\s+(\d+)/.exec(dict)?.[1] ?? 0);
    const index = (text.slice(0, first).match(/\d+/g) ?? []).map(Number);
    look(text, (at) => {
      let number = `${m.index}:${at}`;
      for (let i = 0; i + 1 < index.length && index[i + 1]! + first <= at; i += 2) number = String(index[i]);
      return number;
    });
  }

  const total = Math.max(pages.size, claimed);
  return total > 0 ? total : "unreadable";
}
