import { playerScore, starValue, type LeaderboardEntry, type StarSummary } from "@kaizo/shared";
import { eq, isNull } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "./app";
import { cached } from "./cache";
import type { Db } from "./db/client";
import { players, records } from "./db/schema";
import { activeStars } from "./routes/stars";

/**
 * The leaderboard, worked out from the current list every time, so points follow the tiers as they
 * move. A star is worth starValue(tier); a player's score adds their clears from the most valuable
 * down, each counting POINTS.decay (0.95)× the one before (playerScore).
 *
 * `list` is the stored star list (activeStars). Turso bills every row a query touches, a join's
 * lookups included, so clears and players are read on their own and matched up here: about 9,700
 * rows instead of the 28,000 a three-table join reads.
 */
export async function computeLeaderboard(db: Db, list: StarSummary[]): Promise<LeaderboardEntry[]> {
  const [clearRows, playerRows] = await Promise.all([
    db.select({ playerId: records.playerId, starId: records.starId }).from(records).where(eq(records.status, "approved")),
    db.select({ id: players.id, slug: players.slug, displayName: players.displayName, country: players.country }).from(players).where(isNull(players.bannedAt)),
  ]);
  const starById = new Map(list.map((s) => [s.id, s]));
  const playerById = new Map(playerRows.map((p) => [p.id, p]));
  // Approved clears of stars on the list by players who aren't banned (the list holds only active stars).
  const rows = clearRows.flatMap(({ playerId, starId }) => {
    const star = starById.get(starId);
    const player = playerById.get(playerId);
    return star && player
      ? [{ playerId, slug: player.slug, displayName: player.displayName, country: player.country, starId, starSlug: star.slug, stage: star.stage, name: star.name, tier: star.tier }]
      : [];
  });

  // Clear counts break ties for "hardest clear": in one tier, the star fewer people have cleared.
  const clearCount = new Map<number, number>();
  for (const r of rows) clearCount.set(r.starId, (clearCount.get(r.starId) ?? 0) + 1);

  type Acc = Omit<LeaderboardEntry, "rank" | "points"> & { values: number[]; hardestId: number };
  const byPlayer = new Map<number, Acc>();
  for (const r of rows) {
    const star = { slug: r.starSlug, stage: r.stage, name: r.name, tier: r.tier };
    let e = byPlayer.get(r.playerId);
    if (!e) {
      e = { player: { id: r.playerId, slug: r.slug, displayName: r.displayName, country: r.country }, clears: 0, hardest: star, hardestId: r.starId, values: [] };
      byPlayer.set(r.playerId, e);
    }
    e.values.push(starValue(r.tier));
    e.clears += 1;
    if (r.tier > e.hardest.tier || (r.tier === e.hardest.tier && clearCount.get(r.starId)! < clearCount.get(e.hardestId)!)) {
      e.hardest = star;
      e.hardestId = r.starId;
    }
  }

  const sorted = [...byPlayer.values()]
    .map(({ values, hardestId: _, ...e }) => ({ ...e, points: playerScore(values) }))
    .sort((a, b) => b.points - a.points || b.clears - a.clears || a.player.displayName.localeCompare(b.player.displayName));
  // Equal points share a rank (1, 2, 2, 4…).
  let rank = 0;
  return sorted.map((e, i) => {
    if (i === 0 || e.points !== sorted[i - 1]!.points) rank = i + 1;
    return { ...e, rank };
  });
}

/** The leaderboard, stored until the next edit (src/cache.ts). */
export function leaderboard(c: Context<AppEnv>): Promise<LeaderboardEntry[]> {
  return cached(c, "leaderboard", async () => computeLeaderboard(c.var.db, await activeStars(c)));
}
