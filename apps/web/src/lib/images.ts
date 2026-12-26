"use client";
// Photos are redrawn in the browser before upload: smaller files (well under the 4 MB cap), the right way up,
// and the hidden location and camera details in phone photos (EXIF) are left behind.

const canWebp = () =>
  typeof document !== "undefined" &&
  document.createElement("canvas").toDataURL("image/webp").startsWith("data:image/webp");

async function encode(canvas: HTMLCanvasElement, quality: number) {
  const type = canWebp() ? "image/webp" : "image/jpeg";
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, quality));
  if (!blob) throw new Error("Couldn't prepare that photo");
  return blob;
}

const renamed = (name: string, type: string) =>
  `${name.replace(/\.[^.]+$/, "") || "photo"}.${type === "image/webp" ? "webp" : "jpg"}`;

/** Fits a photo inside maxSide pixels. Not an image (a PDF): returned untouched. */
export async function shrinkImage(file: File, maxSide = 2048, quality = 0.85): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") return file;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file; // the browser can't read it; the server decides
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await encode(canvas, quality);
  return new File([blob], renamed(file.name, blob.type), { type: blob.type });
}

/** A centred square, side × side: avatars and workspace pictures. */
export async function squareImage(file: File, side = 512): Promise<File> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error("Use a JPG, PNG or WebP picture");
  const s = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(side, s);
  canvas
    .getContext("2d")!
    .drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await encode(canvas, 0.9);
  return new File([blob], renamed(file.name, blob.type), { type: blob.type });
}
