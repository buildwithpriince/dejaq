// Photos are redrawn on the device before they are sent. A camera photo can carry the
// place it was taken in its metadata; a redrawn one carries nothing but the picture.
// It is also a lot smaller, and still sharp enough to read small print.

const LONGEST_SIDE = 2600;
const QUALITY = 0.85;

/** The photo as a plain JPEG. Throws when this browser can't open it. */
export async function redrawPhoto(file: Blob, longest = LONGEST_SIDE, quality = QUALITY): Promise<Blob> {
  const image = await createImageBitmap(file); // turns it upright, too
  const scale = Math.min(1, longest / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.fillStyle = "#fff"; // see-through PNGs would turn black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return asJpeg(canvas, quality);
}

export function asJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no blob"))), "image/jpeg", quality),
  );
}
