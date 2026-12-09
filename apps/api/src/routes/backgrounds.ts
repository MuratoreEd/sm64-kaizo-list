import type { BackgroundSlide } from "@kaizo/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { images, levelHeaders } from "../db/schema";
import { headerImage } from "../images/headers";
import { levelKey } from "../levels";
import { activeStars } from "./stars";

/**
 * GET /backgrounds: the site-wide slideshow. It's every level header of a level on the list, in list
 * order (by the level's hardest star), captioned with the level's stage. A picture used by several
 * levels shows once.
 */
export const backgroundsRoute = new Hono<AppEnv>().get("/", async (c) => {
  const [list, headers] = await Promise.all([
    activeStars(c),
    c.var.db
      .select({ level: levelHeaders.level, imageId: levelHeaders.imageId, key: images.key, focusX: levelHeaders.focusX, focusY: levelHeaders.focusY })
      .from(levelHeaders)
      .innerJoin(images, eq(levelHeaders.imageId, images.id)),
  ]);
  const byLevel = new Map(headers.map((h) => [h.level, h]));
  const seen = new Set<number>();
  const out: BackgroundSlide[] = [];
  for (const s of list) {
    const h = byLevel.get(levelKey(s.stage, s.hacks.map((x) => x.id)));
    if (!h || seen.has(h.imageId)) continue;
    seen.add(h.imageId);
    out.push({
      id: h.imageId,
      image: headerImage(c, h.imageId, h.key, h.focusX, h.focusY)!,
      caption: s.stage.trim(),
      hacks: s.hacks.map((x) => x.name ?? x.abbreviation),
      starSlug: s.slug,
    });
  }
  return c.json(out);
});
