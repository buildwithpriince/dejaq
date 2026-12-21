// Turns what a student picked (a PDF, photos, or both) into page pictures on their own device, so
// they see exactly what is sent and can cover or leave out parts of it first.

import type { PDFDocumentLoadingTask } from "pdfjs-dist";
import { PAGE_MAX_BYTES } from "@shared/own";
import { UPLOAD_MAX_BYTES } from "@shared/upload";
import { asJpeg, redrawPhoto } from "./photo";
import { UploadError } from "./uploads";

/** Sharp enough to read small print, small enough that a whole paper is a few MB. */
const PAGE_WIDTH = 1400;
const PAGE_LONGEST = 2000;
const QUALITIES = [0.65, 0.5, 0.35];

/** Parts of the page, 0 to 1 from its top left corner. */
export type Box = { x: number; y: number; w: number; h: number };
export type Page = { id: number; picture: Blob; url: string; covered: Box[] };

let nextId = 1;
const pageOf = (picture: Blob): Page => ({ id: nextId++, picture, url: URL.createObjectURL(picture), covered: [] });
export const dropPage = (page: Page) => URL.revokeObjectURL(page.url);

/** The pages in the picked files, in order. Throws an UploadError when one can't be used. */
export async function makePages(files: readonly File[], room: number): Promise<Page[]> {
  const pages: Page[] = [];
  try {
    for (const file of files) {
      const left = room - pages.length;
      if (left <= 0) throw tooMany();
      if (file.type === "application/pdf") pages.push(...(await fromPdf(file, left)));
      else if (file.type.startsWith("image/")) pages.push(pageOf(await photo(file)));
      else throw new UploadError("that's not a PDF or a photo. PDF, JPG, PNG and WebP work.");
    }
    return pages;
  } catch (err) {
    pages.forEach(dropPage);
    throw err;
  }
}

const tooMany = () => new UploadError("that's more than 12 pages. one paper at a time.");

async function photo(file: Blob): Promise<Blob> {
  for (const quality of QUALITIES) {
    const picture = await redrawPhoto(file, PAGE_LONGEST, quality).catch(() => {
      throw new UploadError("this browser can't open that photo. a JPG or a PDF works.");
    });
    if (picture.size <= PAGE_MAX_BYTES) return picture;
  }
  throw new UploadError("that photo is too detailed to send. take it again from a bit further away.");
}

/** The PDF reader is big, so it is only loaded by the first PDF. */
const loadReader = async () => {
  const [pdf, worker] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  return pdf;
};

async function fromPdf(file: File, room: number): Promise<Page[]> {
  if (file.size > UPLOAD_MAX_BYTES * 3) throw new UploadError("that PDF is over 30 MB. scan it smaller or take photos.");
  const pdf = await loadReader().catch(() => {
    throw new UploadError("the PDF reader didn't load. check your connection and try again.");
  });
  const pages: Page[] = [];
  let task: PDFDocumentLoadingTask | null = null;
  try {
    // Without eval and forms: a PDF from anywhere is only ever drawn.
    task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, enableXfa: false, verbosity: 0 });
    const doc = await task.promise;
    if (doc.numPages > room) throw tooMany();
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(PAGE_WIDTH / size.width, PAGE_LONGEST / size.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
      pages.push(pageOf(await smallEnough(canvas)));
      canvas.width = canvas.height = 0; // phones run out of canvas memory otherwise
      page.cleanup();
    }
    return pages;
  } catch (err) {
    pages.forEach(dropPage);
    if (err instanceof UploadError) throw err;
    throw new UploadError(
      (err as Error | null)?.name === "PasswordException"
        ? "that PDF is locked with a password. save it without one, or take photos."
        : "that PDF didn't open. take photos of the pages instead.",
    );
  } finally {
    void task?.destroy();
  }
}

async function smallEnough(canvas: HTMLCanvasElement): Promise<Blob> {
  for (const quality of QUALITIES) {
    const picture = await asJpeg(canvas, quality);
    if (picture.size <= PAGE_MAX_BYTES) return picture;
  }
  throw new UploadError("a page in there is too detailed to send. take a photo of it instead.");
}

/** The picture that is sent: what was covered is black in it, not just on screen. */
export async function finished(page: Page): Promise<Blob> {
  if (page.covered.length === 0) return page.picture;
  const image = await createImageBitmap(page.picture);
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  image.close();
  ctx.fillStyle = "#000";
  for (const { x, y, w, h } of page.covered) {
    ctx.fillRect(Math.floor(x * canvas.width), Math.floor(y * canvas.height), Math.ceil(w * canvas.width), Math.ceil(h * canvas.height));
  }
  return smallEnough(canvas);
}
