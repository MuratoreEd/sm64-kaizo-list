import { canUse, duelOptions, GAMES, type DuelList } from "@kaizo/shared";
import { and, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../app";
import { requireUser } from "../../auth/session";
import { clearGamesCache, gamesChanged, listUnchanged } from "../../cache";
import { duelPicks, duels, players, users } from "../../db/schema";
import { advanceDuel, advanceMine, clearsOfBoth, duelDetail, duelList, finishDuel, mine, optionsFor, pickDeadline, sideOf, stamp } from "../../games/duels";
import { refuseBanned } from "../../games/players";
import { fail, intParam, jsonBody } from "../../http";
import { id as idField, tier, type Tx } from "../mod/common";

/** The duel in the address, brought up to date. */
async function openDuel(c: Context<AppEnv>) {
  const id = intParam(c, "id");
  const db = c.var.db;
  if (await advanceDuel(db, id)) await clearGamesCache(db); // the season board
  const [duel] = await db.select().from(duels).where(eq(duels.id, id));
  return duel ?? fail(404, "Duel not found");
}

/** Refuses a player who has as many duels as they may: running ones, and challenges they sent. */
async function roomFor(tx: Tx, userId: number, message: string) {
  const open = await tx
    .select({ id: duels.id })
    .from(duels)
    .where(and(mine(userId), or(eq(duels.status, "active"), and(eq(duels.status, "challenged"), eq(duels.challengerId, userId)))));
  if (open.length >= GAMES.duels.maxActive) fail(409, message);
}
const TOO_MANY = `You can have at most ${GAMES.duels.maxActive} duels at a time`;

export const duelsRoute = new Hono<AppEnv>()
  .get("/", async (c) => {
    const db = c.var.db;
    if (c.var.user && (await advanceMine(db, c.var.user.id))) await clearGamesCache(db);
    return c.json((await duelList(db, c.var.user?.id)) satisfies DuelList);
  })

  /** How many duels wait for you to answer or pick. Only looks, so it's cheap enough for every page. */
  .get("/turns", async (c) => {
    const user = requireUser(c.var.user);
    const open = await c.var.db
      .select({ duel: duels, picked: duelPicks.forUserId })
      .from(duels)
      .leftJoin(duelPicks, and(eq(duelPicks.duelId, duels.id), eq(duelPicks.round, duels.round)))
      .where(and(mine(user.id), inArray(duels.status, ["challenged", "active"])));
    const waiting = new Set(open.filter(({ duel: d }) => (d.status === "challenged" ? d.opponentId === user.id : !d.playBy)).map((r) => r.duel.id));
    for (const r of open) if (r.duel.status === "active" && r.picked !== null && r.picked !== user.id) waiting.delete(r.duel.id);
    return c.json({ count: waiting.size });
  })

  /** Players you can challenge: those with an account. */
  .get("/opponents", async (c) => {
    const user = requireUser(c.var.user);
    const rows = await c.var.db
      .select({ id: users.id, role: users.role, slug: players.slug, displayName: players.displayName })
      .from(users)
      .innerJoin(players, eq(users.playerId, players.id))
      .where(isNull(players.bannedAt));
    return c.json(
      rows
        .filter((r) => r.id !== user.id && canUse(r.role, "games"))
        .map(({ slug, displayName }) => ({ slug, displayName }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    );
  })

  .get("/:id{[0-9]+}", async (c) => c.json(await duelDetail(c.var.db, await openDuel(c), c.var.user?.id)))

  .post("/", async (c) => {
    listUnchanged(c);
    const user = requireUser(c.var.user);
    const db = c.var.db;
    if (!user.playerId) fail(403, "Your account has to be linked to a player first");
    await refuseBanned(db, user);
    const body = await jsonBody(c);
    const rules = GAMES.duels;
    const [tierMin, tierMax] = [tier(body, "tierMin"), tier(body, "tierMax")];
    if (tierMin > tierMax) fail(400, "The easiest tier has to be below the hardest");
    const letters = rules.letters.find((n) => n === body.letters) ?? fail(400, "Pick a short or a full game");
    const roundDays = rules.roundDays.find((n) => n === body.roundDays) ?? fail(400, "Pick how long a round is");
    const [other] = await db
      .select({ id: users.id, role: users.role, bannedAt: players.bannedAt })
      .from(users)
      .innerJoin(players, eq(users.playerId, players.id))
      .where(eq(players.slug, String(body.opponent)));
    if (!other || other.bannedAt || !canUse(other.role, "games")) fail(404, "That player can't be challenged");
    if (other.id === user.id) fail(400, "You can't challenge yourself");
    const id = await db.transaction(async (tx) => {
      await roomFor(tx, user.id, TOO_MANY);
      const [open] = await tx
        .select({ id: duels.id })
        .from(duels)
        .where(and(mine(user.id), mine(other.id), inArray(duels.status, ["challenged", "active"])));
      if (open) fail(409, "You already have a duel with this player");
      const clears = await clearsOfBoth(tx, [user.id, other.id]);
      const range = { from: tierMin, to: tierMax };
      const [yours, theirs] = [clears(user.id), clears(other.id)];
      const ids = (list: { id: number }[]) => new Set(list.map((s) => s.id));
      if (Math.min(duelOptions(yours, ids(theirs), range).length, duelOptions(theirs, ids(yours), range).length) < letters)
        fail(400, `Each of you needs at least ${letters} stars in that range that the other hasn't cleared. Try a wider one.`);
      const [duel] = await tx
        .insert(duels)
        .values({ challengerId: user.id, opponentId: other.id, tierMin, tierMax, letters, roundDays, createdAt: stamp(Date.now()) })
        .returning({ id: duels.id });
      return duel!.id;
    });
    return c.json({ id }, 201);
  })

  /** accept or decline a challenge, cancel your own, or give up a running duel. */
  .post("/:id{[0-9]+}/:action{accept|decline|cancel|give-up}", async (c) => {
    listUnchanged(c);
    const user = requireUser(c.var.user);
    const action = c.req.param("action");
    await refuseBanned(c.var.db, user);
    const duel = await openDuel(c);
    const you = sideOf(duel, user.id) ?? fail(403, "This isn't your duel");
    const paid = await c.var.db.transaction(async (tx) => {
      if (action === "give-up") {
        const picks = await tx.select().from(duelPicks).where(eq(duelPicks.duelId, duel.id));
        const winner = you === "challenger" ? duel.opponentId : duel.challengerId;
        if (duel.status !== "active") fail(409, "This duel isn't running");
        return finishDuel(tx, duel, picks, winner, [winner]);
      }
      if ((action === "cancel") !== (you === "challenger")) fail(403, "That's for the other player to do");
      if (action === "accept") await roomFor(tx, user.id, TOO_MANY);
      const change = action === "accept" ? { status: "active" as const, round: 1, pickBy: pickDeadline(Date.now()) } : { status: "declined" as const, endedAt: stamp(Date.now()) };
      const changed = await tx.update(duels).set(change).where(and(eq(duels.id, duel.id), eq(duels.status, "challenged"))).returning({ id: duels.id });
      if (!changed.length) fail(409, "This challenge isn't open any more");
      return false;
    });
    if (paid) gamesChanged(c);
    return c.json({ ok: true });
  })

  /** Set the other player this round's star. */
  .post("/:id{[0-9]+}/pick", async (c) => {
    listUnchanged(c);
    const user = requireUser(c.var.user);
    await refuseBanned(c.var.db, user);
    const starId = idField(await jsonBody(c), "starId");
    const duel = await openDuel(c);
    const you = sideOf(duel, user.id) ?? fail(403, "This isn't your duel");
    if (duel.status !== "active" || duel.playBy) fail(409, "It isn't time to pick");
    const forUserId = you === "challenger" ? duel.opponentId : duel.challengerId;
    await c.var.db.transaction(async (tx) => {
      const picks = await tx.select().from(duelPicks).where(eq(duelPicks.duelId, duel.id));
      if (picks.some((p) => p.round === duel.round && p.forUserId === forUserId)) fail(409, "You've already picked");
      if (!(await optionsFor(tx, duel, user.id, picks)).some((s) => s.id === starId))
        fail(400, "Pick a star you've cleared and they haven't, inside the range and not used before");
      await tx.insert(duelPicks).values({ duelId: duel.id, round: duel.round, forUserId, starId, createdAt: stamp(Date.now()) });
    });
    await openDuel(c); // starts the round when both are in
    return c.json({ ok: true });
  });
