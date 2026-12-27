// The season board, and the badges given when a season ends.
import { addDays, GAMES, previousSeason, seasonDays, seasonOf, utcDay, type BadgeKey, type SeasonEntry } from "@kaizo/shared";
import { and, eq, gt, isNull, sum } from "drizzle-orm";
import type { Db } from "../db/client";
import { badges, players, rewards, users } from "../db/schema";

/** Everyone with points in a season, best first. Banned players and accounts without a player are left out. */
export async function seasonEntries(db: Db, season: string): Promise<(SeasonEntry & { userId: number })[]> {
  const rows = await db
    .select({
      userId: users.id,
      player: { id: players.id, slug: players.slug, displayName: players.displayName },
      kind: rewards.kind,
      points: sum(rewards.points).mapWith(Number),
    })
    .from(rewards)
    .innerJoin(users, eq(rewards.userId, users.id))
    .innerJoin(players, eq(users.playerId, players.id))
    .where(and(eq(rewards.season, season), gt(rewards.points, 0), isNull(rewards.revokedAt), isNull(players.bannedAt)))
    .groupBy(users.id, rewards.kind);
  const byUser = new Map<number, Omit<SeasonEntry, "rank"> & { userId: number }>();
  for (const r of rows) {
    const e = byUser.get(r.userId) ?? { userId: r.userId, player: r.player, points: 0, sources: {} };
    e.points += r.points;
    e.sources[r.kind] = r.points;
    byUser.set(r.userId, e);
  }
  const sorted = [...byUser.values()].sort((a, b) => b.points - a.points || a.player.displayName.localeCompare(b.player.displayName));
  // Equal points share a rank (1, 2, 2, 4…).
  let rank = 0;
  return sorted.map((e, i) => {
    if (i === 0 || e.points !== sorted[i - 1]!.points) rank = i + 1;
    return { ...e, rank };
  });
}

/** Gives out last season's badges once it has been over for GAMES.seasonCloseDays. Safe to run twice. */
export async function closeSeason(db: Db, now = Date.now()) {
  const today = utcDay(now);
  const season = previousSeason(seasonOf(today));
  if (!season || today < addDays(seasonDays(season).until, GAMES.seasonCloseDays)) return;
  const [done] = await db.select({ userId: badges.userId }).from(badges).where(eq(badges.season, season)).limit(1);
  if (done) return;
  const won = (await seasonEntries(db, season)).flatMap((e): { userId: number; key: BadgeKey; season: string }[] =>
    e.rank <= 3
      ? [{ userId: e.userId, key: `season-${e.rank as 1 | 2 | 3}`, season }]
      : e.points >= GAMES.seasonBadgePoints
        ? [{ userId: e.userId, key: "season-100", season }]
        : [],
  );
  if (won.length) await db.insert(badges).values(won).onConflictDoNothing();
}
