import { IMAGE_UPLOAD, type UploadedImage } from "@kaizo/shared";
import { Hono } from "hono";
import { listUnchanged } from "../../cache";
import { bodyLimit } from "hono/body-limit";
import type { AppEnv } from "../../app";
import { logAction } from "../../audit";
import { images } from "../../db/schema";
import { fail } from "../../http";
import { imageUrl } from "../../images/headers";

const EXT: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };

/** Checks the file really is the type it claims, from its first bytes. */
function looksLike(type: string, b: Uint8Array): boolean {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  switch (type) {
    case "image/webp":
      return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
    case "image/jpeg":
      return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case "image/png":
      return b[0] === 0x89 && ascii(1, 4) === "PNG";
    default:
      return false;
  }
}

/** POST /mod/images with the raw image as the body and its type as Content-Type. */
export const modImagesRoute = new Hono<AppEnv>().post(
  "/",
  bodyLimit({ maxSize: IMAGE_UPLOAD.maxBytes, onError: () => fail(413, `Images can be at most ${IMAGE_UPLOAD.maxBytes / 1024 / 1024} MB`) }),
  async (c) => {
  listUnchanged(c); // an uploaded picture isn't shown until it's placed somewhere
  const actor = c.var.user!;
  const type = (c.req.header("Content-Type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (!(IMAGE_UPLOAD.types as readonly string[]).includes(type)) fail(415, "Upload a WebP, JPEG or PNG image");
  const declared = Number(c.req.header("Content-Length") ?? 0);
  const limitMb = IMAGE_UPLOAD.maxBytes / 1024 / 1024;
  if (declared > IMAGE_UPLOAD.maxBytes) fail(413, `Images can be at most ${limitMb} MB`);
  const body = await c.req.arrayBuffer();
  if (body.byteLength === 0) fail(400, "The upload was empty");
  if (body.byteLength > IMAGE_UPLOAD.maxBytes) fail(413, `Images can be at most ${limitMb} MB`);
  if (!looksLike(type, new Uint8Array(body, 0, Math.min(16, body.byteLength)))) fail(400, `That file isn't a valid ${EXT[type]!.toUpperCase()} image`);

  const key = `img/${crypto.randomUUID()}.${EXT[type]}`;
  await c.var.images.put(key, body, type);
  const db = c.var.db;
  const [row] = await db.insert(images).values({ key, contentType: type, bytes: body.byteLength, uploadedBy: actor.id }).returning();
  await logAction(db, actor.id, "image.upload", { type: "image", id: row!.id }, undefined, { key, bytes: body.byteLength });
  const out: UploadedImage = { id: row!.id, url: imageUrl(c, key) };
  return c.json(out, 201);
  },
);
