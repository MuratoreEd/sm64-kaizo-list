import { compareStars, decayedValues, hasRole, type PlayerDetail, type PlayerSummary } from "@kaizo/shared";
import { and, asc, eq, isNotNull, isNull, or } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../app";
import { playerAliases, players, records, stars, users } from "../db/schema";
import { cached } from "../cache";
import { leaderboard } from "../points";
import { activeStars } from "./stars";

export interface NamedPlayer extends PlayerSummary {
  aliases: string[];
  /** Some account is already linked to this player. */
  claimed: boolean;
  banned: boolean;
}

export const toSummary = ({ id, slug, displayName, country }: NamedPlayer): PlayerSummary => ({ id, slug, displayName, country });

/** Every player, with their old names: a stored list, so reading it costs 2 rows. */
export function playerNames(c: Context<AppEnv>): Promise<NamedPlayer[]> {
  return cached(c, "player-names-v2", async () => {
    const [rows, aliases, linked] = await Promise.all([
      c.var.db
        .select({ id: players.id, slug: players.slug, displayName: players.displayName, country: players.country, bannedAt: players.bannedAt })
        .from(players)
        .orderBy(asc(players.displayName)),
      c.var.db.select().from(playerAliases),
      c.var.db.select({ playerId: users.playerId }).from(users).where(isNotNull(users.playerId)),
    ]);
    const byPlayer = new Map<number, string[]>();
    for (const a of aliases) byPlayer.set(a.playerId, [...(byPlayer.get(a.playerId) ?? []), a.alias]);
    const claimed = new Set(linked.map((l) => l.playerId));
    return rows.map(({ bannedAt, ...p }) => ({ ...p, aliases: byPlayer.get(p.id) ?? [], claimed: claimed.has(p.id), banned: !!bannedAt }));
  });
}

export const playersRoute = new Hono<AppEnv>()
  /** Search by name or old alias, for pickers. Searches a stored list of names (2 rows read). */
  .get("/", async (c) => {
    const q = (c.req.query("search") ?? "").trim().toLowerCase();
    if (!q) return c.json([] as PlayerSummary[]);
    const found = (await playerNames(c))
      .filter((p) => p.displayName.toLowerCase().includes(q) || p.aliases.some((a) => a.toLowerCase().includes(q)))
      .slice(0, 20)
      .map(toSummary);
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

  const [recs, aliases, list, board] = await Promise.all([
    db
      .select({ record: records, starId: stars.id, starter: { id: stars.id, slug: stars.slug, stage: stars.stage, name: stars.name, order: stars.starterOrder } })
      .from(records)
      .innerJoin(stars, eq(records.starId, stars.id))
      .where(and(eq(records.playerId, player.id), eq(records.status, "approved"), or(isNull(stars.archivedAt), isNotNull(stars.starterOrder)))),
    db.select({ alias: playerAliases.alias }).from(playerAliases).where(eq(playerAliases.playerId, player.id)),
    activeStars(c).then((l) => new Map(l.map((s) => [s.id, s]))),
    leaderboard(c),
  ]);
  const entry = board.find((e) => e.player.id === player.id);
  // Hardest first, which is also the order the score decays in.
  const cleared = recs.flatMap(({ record, starId }) => (list.has(starId) ? [{ record, star: list.get(starId)! }] : []));
  cleared.sort((a, b) => compareStars(a.star, b.star));
  const counted = decayedValues(cleared.map((r) => r.star.points ?? 0));

  const body: PlayerDetail = {
    id: player.id,
    slug: player.slug,
    displayName: player.displayName,
    country: player.country,
    aliases: aliases.map((a) => a.alias).sort(),
    rank: entry?.rank ?? null,
    points: entry?.points ?? 0,
    ban: player.bannedAt ? { at: player.bannedAt, reason: player.banReason, by: bannedBy ?? null } : null,
    records: cleared.map(({ record, star }, i) => ({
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
        tier: star.tier,
        points: star.points,
        clearCount: star.clearCount,
        anchor: star.anchor,
      },
      counted: Math.round(counted[i]!),
    })),
    starters: recs
      .filter((r) => r.starter.order !== null)
      .sort((a, b) => a.starter.order! - b.starter.order!)
      .map(({ starter: { order: _, ...star } }) => star),
  };
  return c.json(body);
});
