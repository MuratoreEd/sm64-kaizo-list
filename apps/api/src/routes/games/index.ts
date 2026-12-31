import { isSeason, seasonDays, seasonOf, seasonsUpTo, utcDay, type Badge, type MyGames, type RewardEntry, type SeasonBoard } from "@kaizo/shared";
import { and, desc, eq, isNull } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../app";
import { requireFeature, requireUser } from "../../auth/session";
import { cached } from "../../cache";
import { badges, rewards, users } from "../../db/schema";
import { collections } from "../../games/collections";
import { myEventSubmissions, starEventList } from "../../games/events";
import { FINISH_KEY } from "../../games/firstSteps";
import { closeSeason, seasonEntries } from "../../games/seasons";
import { balance } from "../../games/wallet";
import { fail, intParam } from "../../http";
import { bountiesRoute } from "./bounties";
import { firstStepsRoute } from "./firstSteps";
import { guessRoute } from "./guess";
import { packsRoute } from "./packs";

function seasonBoard(c: Context<AppEnv>, season: string): Promise<SeasonBoard> {
  const current = seasonOf(utcDay(Date.now()));
  return cached(
    c,
    `season:${season}:${current}`,
    async () => {
      await closeSeason(c.var.db); // in case the nightly job didn't run
      const { from, until } = seasonDays(season);
      const entries = (await seasonEntries(c.var.db, season)).map(({ userId: _, ...e }) => e);
      return { season, from, until, seasons: seasonsUpTo(current), entries };
    },
    "games",
  );
}

export const gamesRoute = new Hono<AppEnv>()
  .use("*", requireFeature("games"))
  .route("/packs", packsRoute)
  .route("/guess", guessRoute)
  .route("/bounties", bountiesRoute)
  .route("/first-steps", firstStepsRoute)

  /** The daily and weekly stars: the ones on now, and past ones. */
  .get("/events", async (c) => c.json(await starEventList(c)))

  /** The season board. ?season=2027-Q1 for a past one. */
  .get("/season", async (c) => {
    const current = seasonOf(utcDay(Date.now()));
    const season = c.req.query("season") ?? current;
    if (!isSeason(season) || season > current) fail(404, "No such season");
    return c.json(await seasonBoard(c, season));
  })

  /** Everyone's letters, most first. */
  .get("/alphabet", async (c) => c.json((await collections(c)).alphabet))

  /** Everyone's steps lit, most first. */
  .get("/stairs", async (c) => c.json((await collections(c)).stairs))

  /** Your coins, season points and event submissions. */
  .get("/me", async (c) => {
    const user = requireUser(c.var.user);
    const season = seasonOf(utcDay(Date.now()));
    const [coins, events, board] = await Promise.all([balance(c.var.db, user.id), myEventSubmissions(c.var.db, user.id), seasonBoard(c, season)]);
    const mine = board.entries.find((e) => e.player.id === user.playerId);
    return c.json({
      coins,
      season: { id: season, points: mine?.points ?? 0, rank: mine?.rank ?? null },
      events: Object.fromEntries(events),
    } satisfies MyGames);
  })

  /** Your coin history, newest first. */
  .get("/rewards", async (c) => {
    const user = requireUser(c.var.user);
    const rows = await c.var.db.select().from(rewards).where(eq(rewards.userId, user.id)).orderBy(desc(rewards.id)).limit(200);
    return c.json(
      rows.map((r): RewardEntry => {
        const { records: _, ...note } = r.note ?? {};
        return { id: r.id, kind: r.kind, coins: r.coins, points: r.points, note: r.note ? note : null, createdAt: r.createdAt, revoked: !!r.revokedAt };
      }),
    );
  })

  .get("/players/:id/badges", async (c) => {
    const db = c.var.db;
    const playerId = intParam(c, "id");
    const [rows, finished] = await Promise.all([
      db
        .select({ key: badges.key, season: badges.season })
        .from(badges)
        .innerJoin(users, eq(badges.userId, users.id))
        .where(eq(users.playerId, playerId))
        .orderBy(desc(badges.season), badges.key),
      // Finishing First Steps is a reward already, so its badge isn't stored again.
      db
        .select({ season: rewards.season })
        .from(rewards)
        .innerJoin(users, eq(rewards.userId, users.id))
        .where(and(eq(users.playerId, playerId), eq(rewards.key, FINISH_KEY), isNull(rewards.revokedAt))),
    ]);
    return c.json([...rows, ...finished.map((f): Badge => ({ key: "first-steps", season: f.season }))] satisfies Badge[]);
  });
