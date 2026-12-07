import { asc, desc, eq, gt, lt, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { logAction } from "../../audit";
import { backgroundSlides } from "../../db/schema";
import { fail, intParam, jsonBody } from "../../http";
import { parsePlacement } from "../../images/headers";
import { loadSlide, SLIDE_FIELDS } from "../backgrounds";
import { diff, text, type Tx } from "./common";

/** Reads { imageId, focusX, focusY, caption }; the image is required. */
async function parseSlide(tx: Tx, body: Record<string, unknown>) {
  const placement = await parsePlacement(tx, body);
  if (placement.imageId === null) fail(400, "Pick a picture for the slide");
  return { ...placement, imageId: placement.imageId, caption: text(body, "caption", { max: 120 }) };
}

const pick = (row: Record<string, unknown>) => Object.fromEntries(SLIDE_FIELDS.map((k) => [k, row[k] ?? null]));

/** /mod/backgrounds: add, change, reorder and remove slideshow pictures. */
export const modBackgroundsRoute = new Hono<AppEnv>()
  .post("/", async (c) => {
    const actor = c.var.user!;
    const db = c.var.db;
    const input = await parseSlide(db, await jsonBody(c));
    const slide = await db.transaction(async (tx) => {
      const [{ last }] = (await tx.select({ last: sql<number>`coalesce(max(${backgroundSlides.sortKey}), 0)` }).from(backgroundSlides)) as [{ last: number }];
      const [row] = await tx.insert(backgroundSlides).values({ ...input, sortKey: last + 1, createdBy: actor.id }).returning();
      await logAction(tx, actor.id, "background.create", { type: "background", id: row!.id }, undefined, row);
      return row!;
    });
    return c.json({ id: slide.id }, 201);
  })
  .put("/:id", async (c) => {
    const actor = c.var.user!;
    const id = intParam(c, "id");
    const db = c.var.db;
    const input = await parseSlide(db, await jsonBody(c));
    const current = await loadSlide(db, id);
    if (!current) fail(404, "Slide not found");
    const { before, after, changed } = diff(pick(current), input);
    if (!changed) return c.json({ ok: true, changed: false });
    await db.transaction(async (tx) => {
      await tx.update(backgroundSlides).set(after).where(eq(backgroundSlides.id, id));
      await logAction(tx, actor.id, "background.update", { type: "background", id }, before, after);
    });
    return c.json({ ok: true, changed: true });
  })
  .post("/:id/move", async (c) => {
    const actor = c.var.user!;
    const id = intParam(c, "id");
    const direction = (await jsonBody(c)).direction;
    if (direction !== "up" && direction !== "down") fail(400, "direction must be up or down");
    await c.var.db.transaction(async (tx) => {
      const current = await loadSlide(tx, id);
      if (!current) fail(404, "Slide not found");
      const [other] = await tx
        .select()
        .from(backgroundSlides)
        .where(direction === "up" ? lt(backgroundSlides.sortKey, current.sortKey) : gt(backgroundSlides.sortKey, current.sortKey))
        .orderBy(direction === "up" ? desc(backgroundSlides.sortKey) : asc(backgroundSlides.sortKey))
        .limit(1);
      if (!other) return;
      await tx.update(backgroundSlides).set({ sortKey: other.sortKey }).where(eq(backgroundSlides.id, current.id));
      await tx.update(backgroundSlides).set({ sortKey: current.sortKey }).where(eq(backgroundSlides.id, other.id));
      await logAction(tx, actor.id, "background.move", { type: "background", id }, undefined, { direction });
    });
    return c.json({ ok: true });
  })
  .delete("/:id", async (c) => {
    const actor = c.var.user!;
    const id = intParam(c, "id");
    await c.var.db.transaction(async (tx) => {
      const [row] = await tx.delete(backgroundSlides).where(eq(backgroundSlides.id, id)).returning();
      if (!row) fail(404, "Slide not found");
      await logAction(tx, actor.id, "background.delete", { type: "background", id }, row, undefined);
    });
    return c.json({ ok: true });
  });
