import { LIST_SECTIONS, starPoints, type LeaderboardEntry, type ListSection } from "@kaizo/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "./app";
import { cached } from "./cache";
import type { Db } from "./db/client";
import { players, records, stars } from "./db/schema";

/** Points for every star currently on the list (archived stars aren't worth anything). */
export async function loadStarPoints(db: Db): Promise<Map<number, number>> {
  const list = await db
    .select({ id: stars.id, position: stars.position, tier: stars.tier })
    .from(stars)
    .where(isNull(stars.archivedAt))
    .orderBy(asc(stars.position));
  return starPoints(list);
}

/**
 * The leaderboard, worked out from the current list every time, so points follow the list as it
 * moves. `section` limits it to clears in one part of the list (points per star stay the same).
 */
export async function computeLeaderboard(db: Db, section?: ListSection): Promise<LeaderboardEntry[]> {
  const [points, rows] = await Promise.all([
    loadStarPoints(db),
    db
      .select({
        playerId: players.id,
        slug: players.slug,
        displayName: players.displayName,
        country: players.country,
        starId: stars.id,
        starSlug: stars.slug,
        stage: stars.stage,
        name: stars.name,
        position: stars.position,
      })
      .from(records)
      .innerJoin(stars, eq(records.starId, stars.id))
      .innerJoin(players, eq(records.playerId, players.id))
      .where(and(eq(records.status, "approved"), isNull(stars.archivedAt), isNull(players.bannedAt))),
  ]);

  const byPlayer = new Map<number, Omit<LeaderboardEntry, "rank">>();
  for (const r of rows) {
    if (section && (r.position < section.from || r.position > section.to)) continue;
    const star = { slug: r.starSlug, stage: r.stage, name: r.name, position: r.position };
    let e = byPlayer.get(r.playerId);
    if (!e) {
      e = { player: { id: r.playerId, slug: r.slug, displayName: r.displayName, country: r.country }, points: 0, clears: 0, hardest: star };
      byPlayer.set(r.playerId, e);
    }
    e.points += points.get(r.starId) ?? 0;
    e.clears += 1;
    if (r.position < e.hardest.position) e.hardest = star;
  }

  const sorted = [...byPlayer.values()].sort(
    (a, b) => b.points - a.points || b.clears - a.clears || a.player.displayName.localeCompare(b.player.displayName),
  );
  // Equal points share a rank (1, 2, 2, 4…). Compare rounded, so float noise can't split a tie.
  const key = (p: number) => Math.round(p * 100);
  let rank = 0;
  return sorted.map((e, i) => {
    if (i === 0 || key(e.points) !== key(sorted[i - 1]!.points)) rank = i + 1;
    return { ...e, rank, points: Math.round(e.points * 100) / 100 };
  });
}

/** The leaderboard, stored until the next edit (src/cache.ts). */
export function leaderboard(c: Context<AppEnv>, section?: ListSection): Promise<LeaderboardEntry[]> {
  return cached(c, `leaderboard:${section?.key ?? "all"}`, () => computeLeaderboard(c.var.db, section));
}

export function parseSection(value: string | undefined): ListSection | undefined {
  return LIST_SECTIONS.find((s) => s.key === value);
}
