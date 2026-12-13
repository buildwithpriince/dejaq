// Share cards: render a 360×640 DOM card to a 1080×1920 PNG with html-to-image,
// then hand it to the Web Share API (with files), or download it as a fallback.
// Cards never use the live SVG ink filter (it breaks canvas rendering on iPhone
// Safari); stamps use the pre-made ink texture instead (.dq-print).

import { getFontEmbedCSS, toBlob } from "html-to-image";

export const CARD_W = 360;
export const CARD_H = 640;
const SCALE = 3; // 1080 × 1920

let fontCss: Promise<string> | null = null;

export async function renderCard(node: HTMLElement): Promise<Blob> {
  await document.fonts.ready;
  // Embedding fonts once and reusing the CSS keeps repeat renders fast.
  fontCss ??= getFontEmbedCSS(node).catch(() => "");
  const options = {
    width: CARD_W,
    height: CARD_H,
    pixelRatio: SCALE,
    canvasWidth: CARD_W,
    canvasHeight: CARD_H,
    fontEmbedCSS: await fontCss,
    cacheBust: false,
  };
  // Safari often paints the first pass before images and fonts decode inside
  // the SVG snapshot, so render once to warm up and keep the second result.
  await toBlob(node, options).catch(() => null);
  const blob = await toBlob(node, options);
  if (!blob) throw new Error("render failed");
  return blob;
}

export type ShareResult = "shared" | "downloaded" | "cancelled";

export function canShareFiles(): boolean {
  if (typeof navigator === "undefined" || !navigator.canShare) return false;
  try {
    const probe = new File([new Blob(["x"], { type: "image/png" })], "probe.png", { type: "image/png" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function shareImage(blob: Blob, filename: string, title: string): Promise<ShareResult> {
  const file = new File([blob], filename, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return "shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return "cancelled";
      // Anything else (e.g. permission denied): fall back to a download.
    }
  }
  downloadImage(blob, filename);
  return "downloaded";
}

export function downloadImage(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
