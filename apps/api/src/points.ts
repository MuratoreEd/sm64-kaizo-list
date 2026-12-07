import { LIST_SECTIONS, starPoints, type LeaderboardEntry, type ListSection } from "@kaizo/shared";
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import type { Db } from "./db/client";
import { players, records, stars, submissions, users } from "./db/schema";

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
  const [points, rows, activeRows] = await Promise.all([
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
      .where(and(eq(records.status, "approved"), isNull(stars.archivedAt))),
    // Players whose linked account has submitted something here.
    db
      .selectDistinct({ playerId: users.playerId })
      .from(users)
      .innerJoin(submissions, eq(submissions.userId, users.id))
      .where(isNotNull(users.playerId)),
  ]);
  const active = new Set(activeRows.map((r) => r.playerId));

  const byPlayer = new Map<number, Omit<LeaderboardEntry, "rank">>();
  for (const r of rows) {
    if (section && (r.position < section.from || r.position > section.to)) continue;
    const star = { slug: r.starSlug, stage: r.stage, name: r.name, position: r.position };
    let e = byPlayer.get(r.playerId);
    if (!e) {
      e = { player: { id: r.playerId, slug: r.slug, displayName: r.displayName, country: r.country }, points: 0, clears: 0, hardest: star, active: active.has(r.playerId) };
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

export function parseSection(value: string | undefined): ListSection | undefined {
  return LIST_SECTIONS.find((s) => s.key === value);
}
