import type { BackgroundSlide } from "@kaizo/shared";
import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { backgroundSlides, images } from "../db/schema";
import { headerImage } from "../images/headers";
import type { Tx } from "./mod/common";

/** A slide as stored in the audit log. */
export type SlideRow = typeof backgroundSlides.$inferSelect;
export const SLIDE_FIELDS = ["imageId", "focusX", "focusY", "caption"] as const;

export async function loadSlide(tx: Tx, id: number): Promise<SlideRow | undefined> {
  const [row] = await tx.select().from(backgroundSlides).where(eq(backgroundSlides.id, id));
  return row;
}

/** GET /backgrounds: the slideshow, in order. */
export const backgroundsRoute = new Hono<AppEnv>().get("/", async (c) => {
  const rows = await c.var.db
    .select({ slide: backgroundSlides, key: images.key })
    .from(backgroundSlides)
    .innerJoin(images, eq(backgroundSlides.imageId, images.id))
    .orderBy(asc(backgroundSlides.sortKey), asc(backgroundSlides.id));
  const out: BackgroundSlide[] = rows.map(({ slide, key }) => ({
    id: slide.id,
    image: headerImage(c, slide.imageId, key, slide.focusX, slide.focusY)!,
    caption: slide.caption,
  }));
  return c.json(out);
});
