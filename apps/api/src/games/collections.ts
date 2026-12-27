// The rankings of the alphabet challenge and Endless Stairs (docs/GAMES.md, items 2 and 3).
import { alphabetBoard, stairs, type AlphabetEntry, type StairsEntry, type StarSummary } from "@kaizo/shared";
import { eq, isNull } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../app";
import { cached } from "../cache";
import { players, records } from "../db/schema";
import { activeStars } from "../routes/stars";

export interface Collections {
  alphabet: AlphabetEntry[];
  stairs: StairsEntry[];
}

/**
 * Both rankings, stored together because they're built from the same rows: every approved clear and
 * every player. They only depend on the list, so writes to games leave them stored.
 */
export function collections(c: Context<AppEnv>): Promise<Collections> {
  return cached(c, "games-collections", async () => {
    const db = c.var.db;
    const [list, clears, people] = await Promise.all([
      activeStars(c),
      db.select({ playerId: records.playerId, starId: records.starId }).from(records).where(eq(records.status, "approved")),
      db.select({ id: players.id, slug: players.slug, displayName: players.displayName }).from(players).where(isNull(players.bannedAt)),
    ]);
    const starById = new Map(list.map((s) => [s.id, s]));
    const clearsOf = new Map<number, StarSummary[]>();
    for (const { playerId, starId } of clears) {
      const star = starById.get(starId);
      if (!star) continue;
      const own = clearsOf.get(playerId);
      if (own) own.push(star);
      else clearsOf.set(playerId, [star]);
    }
    const tiers = new Set(list.map((s) => s.tier));
    const boards = people.flatMap((player) => {
      const own = clearsOf.get(player.id);
      if (!own) return [];
      const alphabet = alphabetBoard(own);
      const climbed = stairs(own.map((s) => s.tier), tiers);
      return [{ player, letters: alphabet.stars.size, points: alphabet.points, steps: climbed.lit.size, run: climbed.run }];
    });
    return {
      alphabet: ranked(boards.filter((b) => b.letters > 0).map(({ player, letters, points }) => ({ player, letters, points })), (e) => [e.letters, e.points]),
      stairs: ranked(boards.map(({ player, steps, run }) => ({ player, steps, run })), (e) => [e.steps, e.run]),
    };
  });
}

/** Highest first by `by`, first number first. Equal ones share a rank (1, 2, 2, 4…) and go by name. */
function ranked<E extends { player: { displayName: string } }>(entries: E[], by: (e: E) => [number, number]): (E & { rank: number })[] {
  const compare = (a: E, b: E) => by(b)[0] - by(a)[0] || by(b)[1] - by(a)[1];
  const sorted = [...entries].sort((a, b) => compare(a, b) || a.player.displayName.localeCompare(b.player.displayName));
  let rank = 0;
  return sorted.map((e, i) => {
    if (i === 0 || compare(sorted[i - 1]!, e) !== 0) rank = i + 1;
    return { ...e, rank };
  });
}
