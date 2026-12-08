import type { LevelEntry } from "@kaizo/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { images, levelHeaders } from "../../db/schema";
import { headerImage } from "../../images/headers";
import { levelKey } from "../../levels";
import { activeStars } from "../stars";

/**
 * GET /mod/levels: every level on the list with its stars and header picture, in list order (by its
 * hardest star). Built from the stored star list plus the level_headers rows. A level's header is set
 * with PUT /mod/stars/:id/header on any of its stars.
 */
export const modLevelsRoute = new Hono<AppEnv>().get("/", async (c) => {
  const [list, headers] = await Promise.all([
    activeStars(c),
    c.var.db
      .select({ level: levelHeaders.level, imageId: levelHeaders.imageId, key: images.key, focusX: levelHeaders.focusX, focusY: levelHeaders.focusY })
      .from(levelHeaders)
      .innerJoin(images, eq(levelHeaders.imageId, images.id)),
  ]);
  const byLevel = new Map(headers.map((h) => [h.level, h]));
  const levels = new Map<string, LevelEntry>();
  for (const s of list) {
    const level = levelKey(s.stage, s.hacks.map((h) => h.id));
    let entry = levels.get(level);
    if (!entry) {
      const h = byLevel.get(level);
      entry = { level, stage: s.stage, hacks: s.hacks, stars: [], header: h ? headerImage(c, h.imageId, h.key, h.focusX, h.focusY) : null };
      levels.set(level, entry);
    }
    entry.stars.push({ id: s.id, slug: s.slug, name: s.name, position: s.position, tier: s.tier });
  }
  return c.json([...levels.values()]);
});
