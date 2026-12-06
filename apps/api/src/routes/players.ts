import type { PlayerDetail } from "@kaizo/shared";
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { players, records, stars } from "../db/schema";

export const playersRoute = new Hono<AppEnv>().get("/:slug", async (c) => {
  const db = c.var.db;
  const [player] = await db.select().from(players).where(eq(players.slug, c.req.param("slug"))).limit(1);
  if (!player) return c.json({ error: "Player not found" }, 404);

  const recs = await db
    .select({ record: records, star: stars })
    .from(records)
    .innerJoin(stars, eq(records.starId, stars.id))
    .where(and(eq(records.playerId, player.id), eq(records.status, "approved")))
    .orderBy(asc(stars.position));

  const body: PlayerDetail = {
    id: player.id,
    slug: player.slug,
    displayName: player.displayName,
    country: player.country,
    records: recs.map(({ record, star }) => ({
      id: record.id,
      videoUrl: record.videoUrl,
      completionOrder: record.completionOrder,
      achievedAt: record.achievedAt,
      status: record.status,
      star: { id: star.id, slug: star.slug, stage: star.stage, name: star.name, position: star.position, tier: star.tier },
    })),
  };
  return c.json(body);
});
