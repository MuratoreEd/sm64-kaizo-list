import { isSeason, seasonDays, seasonOf, seasonsUpTo, utcDay, type Badge, type MyBingo, type MyGames, type RewardEntry, type SeasonBoard } from "@kaizo/shared";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../app";
import { requireFeature, requireUser } from "../../auth/session";
import { cached } from "../../cache";
import { badges, rewards, users } from "../../db/schema";
import { collections } from "../../games/collections";
import { myEventSubmissions, starEventList } from "../../games/events";
import { FINISH_KEY } from "../../games/firstSteps";
import { looks } from "../../games/looks";
import { monthly } from "../../games/monthly";
import { closeSeason, seasonEntries } from "../../games/seasons";
import { balance } from "../../games/wallet";
import { fail, intParam } from "../../http";
import { bountiesRoute } from "./bounties";
import { duelsRoute } from "./duels";
import { firstStepsRoute } from "./firstSteps";
import { guessRoute } from "./guess";
import { packsRoute } from "./packs";
import { shopRoute } from "./shop";

async function seasonBoard(c: Context<AppEnv>, season: string): Promise<SeasonBoard> {
  await monthly(c); // pays what Bowser and bingo owe first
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
  .route("/duels", duelsRoute)
  .route("/shop", shopRoute)

  /** The daily and weekly stars: the ones on now, and past ones. */
  .get("/events", async (c) => c.json(await starEventList(c)))

  /** The season board. ?season=2027-Q1 for a past one. */
  .get("/season", async (c) => {
    const current = seasonOf(utcDay(Date.now()));
    const season = c.req.query("season") ?? current;
    if (!isSeason(season) || season > current) fail(404, "No such season");
    return c.json(await seasonBoard(c, season));
  })

  /** This month's Bowser fight, and the ones before. */
  .get("/boss", async (c) => c.json((await monthly(c)).boss))

  /** This month's bingo cards, and who has lines. */
  .get("/bingo", async (c) => c.json((await monthly(c)).bingo))

  /** Your ticks on them. */
  .get("/bingo/me", async (c) => {
    const user = requireUser(c.var.user);
    return c.json((await monthly(c)).ticks[user.id] ?? ({ easy: {}, medium: {}, hard: {} } satisfies MyBingo));
  })

  /** What everyone wears from the shop. */
  .get("/looks", async (c) => c.json(await looks(c)))

  /** Everyone's letters, most first. */
  .get("/alphabet", async (c) => c.json((await collections(c)).alphabet))

  /** Everyone's steps lit, most first. */
  .get("/stairs", async (c) => c.json((await collections(c)).stairs))

  /** Your coins, season points and event submissions. */
  .get("/me", async (c) => {
    const user = requireUser(c.var.user);
    const season = seasonOf(utcDay(Date.now()));
    const board = await seasonBoard(c, season); // before the balance: it may pay out
    const [coins, events] = await Promise.all([balance(c.var.db, user.id), myEventSubmissions(c.var.db, user.id)]);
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
    await monthly(c);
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
    await monthly(c);
    const [rows, finished] = await Promise.all([
      db
        .select({ key: badges.key, season: badges.season })
        .from(badges)
        .innerJoin(users, eq(badges.userId, users.id))
        .where(eq(users.playerId, playerId))
        .orderBy(desc(badges.season), badges.key),
      // Finishing First Steps, beating Bowser and filling a card are rewards already, so those badges aren't stored again.
      db
        .selectDistinct({ kind: rewards.kind, season: rewards.season, month: sql<string | null>`${rewards.note} ->> '$.month'` })
        .from(rewards)
        .innerJoin(users, eq(rewards.userId, users.id))
        .where(and(eq(users.playerId, playerId), isNull(rewards.revokedAt), or(eq(rewards.key, FINISH_KEY), sql`${rewards.key} like 'boss:%:win'`, sql`${rewards.key} like 'bingo:%:full'`))),
    ]);
    const badge = (f: (typeof finished)[number]): Badge =>
      f.kind === "boss" ? { key: "bowser", season: f.month! } : f.kind === "bingo" ? { key: "bingo", season: f.month! } : { key: "first-steps", season: f.season };
    return c.json([...rows, ...finished.map(badge)] satisfies Badge[]);
  });
