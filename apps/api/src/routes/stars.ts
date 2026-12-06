import type { StarDetail, StarSummary } from "@kaizo/shared";
import { and, asc, count, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import type { Db } from "../db/client";
import { hacks, players, records, stars } from "../db/schema";

function starQuery(db: Db) {
  const clears = db
    .select({ starId: records.starId, n: count().as("n") })
    .from(records)
    .where(eq(records.status, "approved"))
    .groupBy(records.starId)
    .as("clears");

  return db
    .select({ star: stars, hack: hacks, clearCount: clears.n })
    .from(stars)
    .innerJoin(hacks, eq(stars.hackId, hacks.id))
    .leftJoin(clears, eq(clears.starId, stars.id))
    .$dynamic();
}

type StarRow = Awaited<ReturnType<ReturnType<typeof starQuery>["execute"]>>[number];

function toSummary({ star, hack, clearCount }: StarRow): StarSummary {
  return {
    id: star.id,
    slug: star.slug,
    name: star.name,
    position: star.position,
    points: star.points,
    hack: { id: hack.id, name: hack.name, creators: hack.creators, url: hack.url },
    clearCount: clearCount ?? 0,
  };
}

export const starsRoute = new Hono<AppEnv>()
  .get("/", async (c) => {
    const rows = await starQuery(c.var.db).orderBy(asc(stars.position));
    return c.json(rows.map(toSummary));
  })
  .get("/:slug", async (c) => {
    const db = c.var.db;
    const [row] = await starQuery(db).where(eq(stars.slug, c.req.param("slug"))).limit(1);
    if (!row) return c.json({ error: "Star not found" }, 404);

    const recs = await db
      .select({ record: records, player: players })
      .from(records)
      .innerJoin(players, eq(records.playerId, players.id))
      .where(and(eq(records.starId, row.star.id), eq(records.status, "approved")))
      .orderBy(asc(records.achievedAt), asc(records.id));

    const body: StarDetail = {
      ...toSummary(row),
      description: row.star.description,
      videoUrl: row.star.videoUrl,
      records: recs.map(({ record, player }) => ({
        id: record.id,
        videoUrl: record.videoUrl,
        timeMs: record.timeMs,
        achievedAt: record.achievedAt,
        status: record.status,
        player: { id: player.id, slug: player.slug, displayName: player.displayName, country: player.country },
      })),
    };
    return c.json(body);
  });
