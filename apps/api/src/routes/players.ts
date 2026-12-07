import type { PlayerDetail, PlayerSummary } from "@kaizo/shared";
import { and, asc, eq, isNull, like, or } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { playerAliases, players, records, stars } from "../db/schema";
import { computeLeaderboard, loadStarPoints } from "../points";

export const playersRoute = new Hono<AppEnv>()
  /** Search by name or old alias, for pickers. */
  .get("/", async (c) => {
    const q = (c.req.query("search") ?? "").trim();
    if (!q) return c.json([] as PlayerSummary[]);
    const pattern = `%${q}%`;
    const rows = await c.var.db
      .selectDistinct({ id: players.id, slug: players.slug, displayName: players.displayName, country: players.country })
      .from(players)
      .leftJoin(playerAliases, eq(playerAliases.playerId, players.id))
      .where(or(like(players.displayName, pattern), like(playerAliases.alias, pattern)))
      .orderBy(asc(players.displayName))
      .limit(20);
    return c.json(rows satisfies PlayerSummary[]);
  })
  .get("/:slug", async (c) => {
  const db = c.var.db;
  const [player] = await db.select().from(players).where(eq(players.slug, c.req.param("slug"))).limit(1);
  if (!player) return c.json({ error: "Player not found" }, 404);

  const [recs, aliases, points, board] = await Promise.all([
    db
      .select({ record: records, star: stars })
      .from(records)
      .innerJoin(stars, eq(records.starId, stars.id))
      .where(and(eq(records.playerId, player.id), eq(records.status, "approved"), isNull(stars.archivedAt)))
      .orderBy(asc(stars.position)),
    db.select({ alias: playerAliases.alias }).from(playerAliases).where(eq(playerAliases.playerId, player.id)),
    loadStarPoints(db),
    computeLeaderboard(db),
  ]);
  const entry = board.find((e) => e.player.id === player.id);

  const body: PlayerDetail = {
    id: player.id,
    slug: player.slug,
    displayName: player.displayName,
    country: player.country,
    aliases: aliases.map((a) => a.alias).sort(),
    rank: entry?.rank ?? null,
    points: entry?.points ?? 0,
    records: recs.map(({ record, star }) => ({
      id: record.id,
      videoUrl: record.videoUrl,
      completionOrder: record.completionOrder,
      achievedAt: record.achievedAt,
      status: record.status,
      star: {
        id: star.id,
        slug: star.slug,
        stage: star.stage,
        name: star.name,
        position: star.position,
        tier: star.tier,
        points: points.has(star.id) ? Math.round(points.get(star.id)! * 100) / 100 : null,
      },
    })),
  };
  return c.json(body);
});
