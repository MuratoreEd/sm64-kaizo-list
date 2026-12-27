import { hasRole, seasonOf, utcDay, type EventPick } from "@kaizo/shared";
import { and, asc, eq, gt, inArray, isNull, lt, ne } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { logAction } from "../../audit";
import { randomToken } from "../../auth/crypto";
import { requireFeature } from "../../auth/session";
import { gamesChanged } from "../../cache";
import { rewards, starEvents, stars, submissions, users } from "../../db/schema";
import { ensureEvents, pickStars } from "../../games/events";
import { balance } from "../../games/settle";
import { fail, intParam, jsonBody, nowIso } from "../../http";
import { id as idField, text } from "./common";

/** Most coins a mod can give or take at once. */
const MAX_COINS = 10_000;

export const modGamesRoute = new Hono<AppEnv>()
  .use("*", requireFeature("games"))

  /** Running and upcoming daily and weekly stars. */
  .get("/events", async (c) => {
    const db = c.var.db;
    await ensureEvents(db);
    const rows = await db
      .select({ event: starEvents, star: stars, by: users.displayName })
      .from(starEvents)
      .innerJoin(stars, eq(starEvents.starId, stars.id))
      .leftJoin(users, eq(starEvents.pickedBy, users.id))
      .where(gt(starEvents.endsAt, nowIso()))
      .orderBy(asc(starEvents.startsAt), asc(starEvents.kind), asc(starEvents.tier));
    const taken = rows.length
      ? await db.selectDistinct({ id: submissions.eventId }).from(submissions).where(inArray(submissions.eventId, rows.map((r) => r.event.id)))
      : [];
    return c.json(
      rows.map(
        ({ event, star, by }): EventPick => ({
          id: event.id,
          kind: event.kind,
          slot: event.slot,
          startsAt: event.startsAt,
          endsAt: event.endsAt,
          star: { id: star.id, slug: star.slug, stage: star.stage, name: star.name, tier: event.tier },
          pickedBy: by,
          taken: taken.some((t) => t.id === event.id),
        }),
      ),
    );
  })

  /** Swap an event's star for `starId`, or for another random one when it's null. */
  .put("/events/:id", async (c) => {
    gamesChanged(c);
    const actor = c.var.user!;
    const eventId = intParam(c, "id");
    const body = await jsonBody(c);
    const db = c.var.db;
    const [event] = await db.select().from(starEvents).where(eq(starEvents.id, eventId));
    if (!event || event.endsAt <= nowIso()) fail(404, "No running or upcoming event with that id");
    const [entry] = await db.select({ id: submissions.id }).from(submissions).where(eq(submissions.eventId, eventId)).limit(1);
    if (entry) fail(409, "Someone has already submitted a clear for this one, so it can't be swapped");

    let pick: { starId: number; tier: number };
    if (body.starId === null) {
      const [random] = await pickStars(db, [event], [event.starId]);
      if (!random) fail(409, "No other star fits");
      pick = random;
    } else {
      const starId = idField(body, "starId");
      const [star] = await db.select({ id: stars.id, tier: stars.tier }).from(stars).where(and(eq(stars.id, starId), isNull(stars.archivedAt)));
      if (!star) fail(404, "Star not found");
      // One submission counts for one event, so a star can't be in two at the same time.
      const [clash] = await db
        .select({ id: starEvents.id })
        .from(starEvents)
        .where(and(eq(starEvents.starId, starId), ne(starEvents.id, eventId), lt(starEvents.startsAt, event.endsAt), gt(starEvents.endsAt, event.startsAt)));
      if (clash) fail(409, "That star is already the daily or a weekly star at that time");
      pick = { starId, tier: star.tier };
    }
    await db.transaction(async (tx) => {
      await tx
        .update(starEvents)
        .set({ starId: pick.starId, tier: pick.tier, pickedBy: body.starId === null ? null : actor.id })
        .where(eq(starEvents.id, eventId));
      const what = { kind: event.kind, slot: event.slot, startsAt: event.startsAt };
      await logAction(tx, actor.id, "event.set", { type: "star", id: pick.starId }, { starId: event.starId }, { starId: pick.starId, ...what });
    });
    return c.json({ ok: true });
  })

  /** Give an account coins, or take some with a negative number. */
  .post("/coins", async (c) => {
    gamesChanged(c);
    const actor = c.var.user!;
    const body = await jsonBody(c);
    const userId = idField(body, "userId");
    const coins = body.coins;
    if (typeof coins !== "number" || !Number.isInteger(coins) || coins === 0 || Math.abs(coins) > MAX_COINS)
      fail(400, `Coins must be a whole number up to ${MAX_COINS}, or below zero to take some`);
    const reason = text(body, "reason", { max: 200, required: true })!;
    if (userId === actor.id && !hasRole(actor.role, "admin")) fail(403, "Another mod has to change your coins");
    const db = c.var.db;
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId));
    if (!user) fail(404, "Account not found");
    await db.transaction(async (tx) => {
      await tx.insert(rewards).values({ userId, key: `mod:${randomToken()}`, kind: "mod", coins, season: seasonOf(utcDay(Date.now())), note: { reason } });
      await logAction(tx, actor.id, "coins.adjust", { type: "user", id: userId }, undefined, { coins, reason });
    });
    return c.json({ coins: await balance(db, userId) });
  });
