import type { HeaderImage } from "@kaizo/shared";
import { eq } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../app";
import { images } from "../db/schema";
import { fail } from "../http";
import type { Tx } from "../routes/mod/common";

/** Public URL of an uploaded image (served by GET /images/…). */
export function imageUrl(c: Context<AppEnv>, key: string): string {
  const origin = (c.env.API_ORIGIN ?? new URL(c.req.url).origin).replace(/\/$/, "");
  return `${origin}/images/${key}`;
}

export function headerImage(c: Context<AppEnv>, imageId: number | null, key: string | null, focusX: number, focusY: number): HeaderImage | null {
  return imageId != null && key ? { imageId, url: imageUrl(c, key), focusX, focusY } : null;
}

export interface Placement {
  imageId: number | null;
  focusX: number;
  focusY: number;
}

function focus(v: unknown, name: string): number {
  if (v === undefined || v === null) return 50;
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 100) fail(400, `${name} must be from 0 to 100`);
  return Math.round(n);
}

/** Reads { imageId, focusX, focusY } and checks the image exists. A null imageId removes the header. */
export async function parsePlacement(tx: Tx, body: Record<string, unknown>): Promise<Placement> {
  if (!("imageId" in body)) fail(400, "imageId is required (null removes the header image)");
  if (body.imageId === null) return { imageId: null, focusX: 50, focusY: 50 };
  const imageId = Number(body.imageId);
  if (!Number.isInteger(imageId) || imageId <= 0) fail(400, "imageId must be an uploaded image's id");
  const [img] = await tx.select({ id: images.id }).from(images).where(eq(images.id, imageId));
  if (!img) fail(400, "That image doesn't exist. Upload it again.");
  return { imageId, focusX: focus(body.focusX, "focusX"), focusY: focus(body.focusY, "focusY") };
}
