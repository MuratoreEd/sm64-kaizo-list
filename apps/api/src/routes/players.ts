import { hasRole, type PlayerDetail, type PlayerSummary } from "@kaizo/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { playerAliases, players, records, stars, users } from "../db/schema";
import { cached } from "../cache";
import { leaderboard } from "../points";
import { activeStars } from "./stars";

export const playersRoute = new Hono<AppEnv>()
  /** Search by name or old alias, for pickers. Searches a stored list of names (2 rows read). */
  .get("/", async (c) => {
    const q = (c.req.query("search") ?? "").trim().toLowerCase();
    if (!q) return c.json([] as PlayerSummary[]);
    const names = await cached(c, "player-names", async () => {
      const [rows, aliases] = await Promise.all([
        c.var.db
          .select({ id: players.id, slug: players.slug, displayName: players.displayName, country: players.country })
          .from(players)
          .orderBy(asc(players.displayName)),
        c.var.db.select().from(playerAliases),
      ]);
      const byPlayer = new Map<number, string[]>();
      for (const a of aliases) byPlayer.set(a.playerId, [...(byPlayer.get(a.playerId) ?? []), a.alias]);
      return rows.map((p) => ({ ...p, aliases: byPlayer.get(p.id) ?? [] }));
    });
    const found = names
      .filter((p) => p.displayName.toLowerCase().includes(q) || p.aliases.some((a) => a.toLowerCase().includes(q)))
      .slice(0, 20)
      .map(({ aliases: _, ...p }) => p);
    return c.json(found satisfies PlayerSummary[]);
  })
  .get("/:slug", async (c) => {
  const db = c.var.db;
  const [player] = await db.select().from(players).where(eq(players.slug, c.req.param("slug"))).limit(1);
  if (!player) return c.json({ error: "Player not found" }, 404);
  // A banned player's page is gone for everyone but mods.
  const isMod = hasRole(c.var.user?.role, "mod");
  if (player.bannedAt && !isMod) return c.json({ error: "Player not found" }, 404);
  const [bannedBy] = player.bannedBy
    ? await db.select({ id: users.id, displayName: users.displayName }).from(users).where(eq(users.id, player.bannedBy))
    : [];

  const [recs, aliases, points, board] = await Promise.all([
    db
      .select({ record: records, star: stars })
      .from(records)
      .innerJoin(stars, eq(records.starId, stars.id))
      .where(and(eq(records.playerId, player.id), eq(records.status, "approved"), isNull(stars.archivedAt)))
      .orderBy(asc(stars.position)),
    db.select({ alias: playerAliases.alias }).from(playerAliases).where(eq(playerAliases.playerId, player.id)),
    activeStars(c).then((list) => new Map(list.flatMap((s) => (s.points === null ? [] : [[s.id, s.points] as const])))),
    leaderboard(c),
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
    ban: player.bannedAt ? { at: player.bannedAt, reason: player.banReason, by: bannedBy ?? null } : null,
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
        points: points.get(star.id) ?? null,
      },
    })),
  };
  return c.json(body);
});
