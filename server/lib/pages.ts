// The pages of a paper, as JPEG pictures the student's browser made. Other students will open
// them, so every one is checked here: a real JPEG, not huge once it is unpacked, and without
// the notes a camera leaves in a file (place, time, device).

import { PAGE_MAX_BYTES, PAGE_MAX_SIDE } from "../../shared/own.js";
import { UPLOAD_MAX_PAGES } from "../../shared/upload.js";

const SOI = 0xd8;
const EOI = 0xd9;
const SOS = 0xda;
const isSize = (m: number) => m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
/** APP0 (JFIF) and APP14 (Adobe) say how to read the colours. All other notes go. */
const isNote = (m: number) => (m >= 0xe1 && m <= 0xef && m !== 0xee) || m === 0xfe;

/** The picture without its notes, or null when it isn't one we take. Reads each byte once at most. */
export function cleanJpeg(data: Buffer): Buffer | null {
  if (data.length > PAGE_MAX_BYTES || data[0] !== 0xff || data[1] !== SOI) return null;
  const keep = [data.subarray(0, 2)];
  let sized = false;
  let at = 2;
  while (at + 4 <= data.length) {
    if (data[at] !== 0xff) return null;
    const marker = data[at + 1]!;
    if (marker === 0xff) {
      at += 1; // filler
      continue;
    }
    const length = data.readUInt16BE(at + 2);
    const end = at + 2 + length;
    if (length < 2 || end > data.length || marker === EOI) return null;
    if (isSize(marker)) {
      if (length < 8) return null;
      const [height, width] = [data.readUInt16BE(at + 5), data.readUInt16BE(at + 7)];
      if (sized || !height || !width || height > PAGE_MAX_SIDE || width > PAGE_MAX_SIDE) return null;
      sized = true;
    }
    if (marker === SOS) {
      // From here on it is the picture itself. Nothing may hide behind its end.
      const last = data.lastIndexOf(Buffer.from([0xff, EOI]));
      if (!sized || last < end) return null;
      keep.push(data.subarray(at, last + 2));
      return Buffer.concat(keep);
    }
    if (!isNote(marker)) keep.push(data.subarray(at, end));
    at = end;
  }
  return null;
}

/** Several pages as one file on disk: the length of each in front of it. */
export function packPages(pages: readonly Buffer[]): Buffer {
  return Buffer.concat(
    pages.flatMap((page) => {
      const size = Buffer.alloc(4);
      size.writeUInt32BE(page.length);
      return [size, page];
    }),
  );
}
export function unpackPages(file: Buffer): Buffer[] {
  const pages: Buffer[] = [];
  for (let at = 0; at < file.length && pages.length < UPLOAD_MAX_PAGES; ) {
    const size = file.readUInt32BE(at);
    pages.push(file.subarray(at + 4, at + 4 + size));
    at += 4 + size;
  }
  return pages;
}
