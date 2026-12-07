import { SITE_HEADER_SLOTS, type SiteHeaders, type SiteHeaderSlot } from "@kaizo/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { images, siteHeaders } from "../db/schema";
import { headerImage } from "../images/headers";
import type { Tx } from "./mod/common";

export const isSlot = (s: string): s is SiteHeaderSlot => SITE_HEADER_SLOTS.some((x) => x.key === s);

/** A slot's placement as stored in the audit log (imageId null = no image). */
export async function loadSlot(tx: Tx, slot: SiteHeaderSlot) {
  const [row] = await tx.select().from(siteHeaders).where(eq(siteHeaders.slot, slot));
  return { slot, imageId: row?.imageId ?? null, focusX: row?.focusX ?? 50, focusY: row?.focusY ?? 50 };
}

export async function applySlot(tx: Tx, slot: SiteHeaderSlot, p: { imageId: number | null; focusX: number; focusY: number }, actorId: number) {
  if (p.imageId === null) {
    await tx.delete(siteHeaders).where(eq(siteHeaders.slot, slot));
    return;
  }
  const values = { imageId: p.imageId, focusX: p.focusX, focusY: p.focusY, updatedBy: actorId, updatedAt: new Date().toISOString() };
  await tx.insert(siteHeaders).values({ slot, ...values }).onConflictDoUpdate({ target: siteHeaders.slot, set: values });
}

/** GET /site-headers: every slot that has an image. */
export const siteHeadersRoute = new Hono<AppEnv>().get("/", async (c) => {
  const rows = await c.var.db
    .select({ slot: siteHeaders.slot, imageId: siteHeaders.imageId, key: images.key, focusX: siteHeaders.focusX, focusY: siteHeaders.focusY })
    .from(siteHeaders)
    .innerJoin(images, eq(siteHeaders.imageId, images.id));
  const out: SiteHeaders = {};
  for (const r of rows) if (isSlot(r.slot)) out[r.slot] = headerImage(c, r.imageId, r.key, r.focusX, r.focusY)!;
  return c.json(out);
});
