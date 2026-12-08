import { hasRole, type HackSummary, type StarDetail, type StarSummary } from "@kaizo/shared";
import { and, asc, count, eq, inArray, isNull } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../app";
import type { Db } from "../db/client";
import { hacks, images, levelHeaders, players, records, starHacks, stars } from "../db/schema";
import { headerImage } from "../images/headers";
import { cached } from "../cache";
import { levelKey } from "../levels";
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
      .innerJoin(players, eq(records.playerId, players.id))
      .where(and(inArray(records.starId, ids), eq(records.status, "approved"), isNull(players.bannedAt)))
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

/** Every star on the list, in order, with hacks, clear counts and points. Stored; see src/cache.ts. */
export function activeStars(c: Context<AppEnv>): Promise<StarSummary[]> {
  return cached(c, "stars", async () => {
    const db = c.var.db;
    const rows = await db.select().from(stars).where(isNull(stars.archivedAt)).orderBy(asc(stars.position));
    return summarize(db, rows);
  });
}

export const starsRoute = new Hono<AppEnv>()
  .get("/", async (c) => {
    return c.json(await activeStars(c));
  })
  .get("/:slug", async (c) => {
    const db = c.var.db;
    // Mods also get banned players' clears (marked), so they can still order and edit them.
    const isMod = hasRole(c.var.user?.role, "mod");
    const [star] = await db.select().from(stars).where(eq(stars.slug, c.req.param("slug"))).limit(1);
    if (!star) return c.json({ error: "Star not found" }, 404);

    const [list, recs] = await Promise.all([
      activeStars(c),
      db
        .select({ record: records, player: players })
        .from(records)
        .innerJoin(players, eq(records.playerId, players.id))
        .where(and(eq(records.starId, star.id), eq(records.status, "approved"), isMod ? undefined : isNull(players.bannedAt)))
        .orderBy(asc(records.completionOrder), asc(records.id)),
    ]);
    // Active stars come from the stored list (2 rows); archived ones aren't in it, so build theirs.
    const summary = (star.archivedAt === null ? list.find((s) => s.id === star.id) : undefined) ?? (await summarize(db, [star]))[0]!;
    // The header picture belongs to the level (stage + hacks), shared by its stars.
    const level = levelKey(summary.stage, summary.hacks.map((h) => h.id));
    const [header] = await db
      .select({ imageId: levelHeaders.imageId, key: images.key, focusX: levelHeaders.focusX, focusY: levelHeaders.focusY })
      .from(levelHeaders)
      .innerJoin(images, eq(levelHeaders.imageId, images.id))
      .where(eq(levelHeaders.level, level));

    const body: StarDetail = {
      ...summary,
      archived: star.archivedAt !== null,
      description: star.description,
      videoUrl: star.videoUrl,
      sourceUrl: star.sourceUrl,
      headerImage: header ? headerImage(c, header.imageId, header.key, header.focusX, header.focusY) : null,
      levelStarCount: list.filter((s) => levelKey(s.stage, s.hacks.map((h) => h.id)) === level).length,
      records: recs.map(({ record, player }) => ({
        id: record.id,
        videoUrl: record.videoUrl,
        completionOrder: record.completionOrder,
        achievedAt: record.achievedAt,
        status: record.status,
        player: {
          id: player.id,
          slug: player.slug,
          displayName: player.displayName,
          country: player.country,
          ...(player.bannedAt ? { banned: true } : {}),
        },
      })),
    };
    return c.json(body);
  });
