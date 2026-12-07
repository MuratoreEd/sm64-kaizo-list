import type { HackSummary, StarDetail, StarSummary } from "@kaizo/shared";
import { and, asc, count, eq, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import type { Db } from "../db/client";
import { hacks, images, players, records, starHacks, stars } from "../db/schema";
import { headerImage } from "../images/headers";
import { loadStarPoints } from "../points";

type StarRow = typeof stars.$inferSelect;

/** Adds hacks and approved clear counts to a set of star rows. */
async function summarize(db: Db, rows: StarRow[]): Promise<StarSummary[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  const [hackRows, clearRows, points] = await Promise.all([
    db
      .select({ starId: starHacks.starId, id: hacks.id, abbreviation: hacks.abbreviation, name: hacks.name })
      .from(starHacks)
      .innerJoin(hacks, eq(starHacks.hackId, hacks.id))
      .where(inArray(starHacks.starId, ids)),
    db
      .select({ starId: records.starId, n: count() })
      .from(records)
      .where(and(inArray(records.starId, ids), eq(records.status, "approved")))
      .groupBy(records.starId),
    loadStarPoints(db),
  ]);

  const hacksByStar = new Map<number, HackSummary[]>();
  for (const { starId, ...hack } of hackRows) {
    hacksByStar.set(starId, [...(hacksByStar.get(starId) ?? []), hack]);
  }
  const clears = new Map(clearRows.map((r) => [r.starId, r.n]));

  return rows.map((s) => ({
    id: s.id,
    slug: s.slug,
    stage: s.stage,
    name: s.name,
    position: s.position,
    tier: s.tier,
    hacks: hacksByStar.get(s.id) ?? [],
    clearCount: clears.get(s.id) ?? 0,
    points: points.has(s.id) ? Math.round(points.get(s.id)! * 100) / 100 : null,
  }));
}

export const starsRoute = new Hono<AppEnv>()
  .get("/", async (c) => {
    const db = c.var.db;
    const rows = await db.select().from(stars).where(isNull(stars.archivedAt)).orderBy(asc(stars.position));
    return c.json(await summarize(db, rows));
  })
  .get("/:slug", async (c) => {
    const db = c.var.db;
    const [star] = await db.select().from(stars).where(eq(stars.slug, c.req.param("slug"))).limit(1);
    if (!star) return c.json({ error: "Star not found" }, 404);

    const [[summary], recs, [img]] = await Promise.all([
      summarize(db, [star]),
      db
        .select({ record: records, player: players })
        .from(records)
        .innerJoin(players, eq(records.playerId, players.id))
        .where(and(eq(records.starId, star.id), eq(records.status, "approved")))
        .orderBy(asc(records.completionOrder), asc(records.id)),
      star.headerImageId
        ? db.select({ key: images.key }).from(images).where(eq(images.id, star.headerImageId))
        : Promise.resolve([] as { key: string }[]),
    ]);

    const body: StarDetail = {
      ...summary!,
      archived: star.archivedAt !== null,
      description: star.description,
      videoUrl: star.videoUrl,
      sourceUrl: star.sourceUrl,
      headerImage: headerImage(c, star.headerImageId, img?.key ?? null, star.headerFocusX, star.headerFocusY),
      records: recs.map(({ record, player }) => ({
        id: record.id,
        videoUrl: record.videoUrl,
        completionOrder: record.completionOrder,
        achievedAt: record.achievedAt,
        status: record.status,
        player: { id: player.id, slug: player.slug, displayName: player.displayName, country: player.country },
      })),
    };
    return c.json(body);
  });
