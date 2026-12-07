import { IMAGE_UPLOAD } from "@kaizo/shared";

const MAX_EDGE = 2400; // wide enough for a full-width header on a large screen

function encode(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Shrinks a picture to at most 2400px on its long edge and re-encodes it as WebP (JPEG where the
 * browser can't write WebP), stepping quality and size down until it fits the upload limit.
 */
export async function prepareImage(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("That file isn't a picture.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This browser can't read that picture. Try a PNG or JPEG.");
  }
  let scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  try {
    for (let attempt = 0; attempt < 6; attempt++) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const quality = attempt < 2 ? 0.86 - attempt * 0.12 : 0.74;
      let blob = await encode(canvas, "image/webp", quality);
      if (!blob || blob.type !== "image/webp") blob = await encode(canvas, "image/jpeg", quality);
      if (blob && blob.size <= IMAGE_UPLOAD.maxBytes) return blob;
      if (attempt >= 1) scale *= 0.8;
    }
  } finally {
    bitmap.close();
  }
  throw new Error("That picture is too large even after shrinking it.");
}
