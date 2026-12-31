import { addDays, GAMES, hasRole, seasonOf, utcDay, type EventPick, type GuessPick, type PackAction, type PackForReview } from "@kaizo/shared";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, or } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { logAction, logActions } from "../../audit";
import { randomToken } from "../../auth/crypto";
import { requireFeature } from "../../auth/session";
import { gamesChanged, listUnchanged } from "../../cache";
import { guessRounds, guessTotals, packReports, rewards, starEvents, starPacks, starPackStars, stars, submissions, users } from "../../db/schema";
import { ensureEvents, pickStars } from "../../games/events";
import { ensureGuessDays, pickClip, upcomingClips } from "../../games/guess";
import { balance } from "../../games/wallet";
import { fail, intParam, jsonBody, nowIso } from "../../http";
import { diff, id as idField, text } from "./common";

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

  /** Guess the Tier's clips from today on. */
  .get("/guess", async (c) => {
    const today = utcDay(Date.now());
    await ensureGuessDays(c.var.db, Array.from({ length: GAMES.guess.aheadDays + 1 }, (_, i) => addDays(today, i)));
    return c.json((await upcomingClips(c.var.db)) satisfies GuessPick[]);
  })

  /** Swap a clip for one of `starId`, or for another random one when it's null. */
  .put("/guess/:day/:round", async (c) => {
    listUnchanged(c);
    const actor = c.var.user!;
    const round = intParam(c, "round");
    const day = c.req.param("day");
    const body = await jsonBody(c);
    const db = c.var.db;
    const [clip] = await db.select().from(guessRounds).where(and(eq(guessRounds.day, day), eq(guessRounds.round, round)));
    if (!clip || day < utcDay(Date.now())) fail(404, "No such clip");
    const pick = await pickClip(db, clip, body.starId === null ? null : idField(body, "starId"));
    await db.transaction(async (tx) => {
      const [guessed] = await tx.select({ day: guessTotals.day }).from(guessTotals).where(and(eq(guessTotals.day, day), eq(guessTotals.round, round))).limit(1);
      if (guessed) fail(409, "Someone has already guessed this one, so it can't be swapped");
      await tx.update(guessRounds).set(pick).where(and(eq(guessRounds.day, day), eq(guessRounds.round, round)));
      await logAction(tx, actor.id, "guess.set", { type: "star", id: pick.starId }, { starId: clip.starId }, { starId: pick.starId, day });
    });
    return c.json({ ok: true });
  })

  /** Reported and hidden packs. */
  .get("/packs", async (c) => {
    const db = c.var.db;
    const [reports, hidden] = await Promise.all([
      db
        .select({ packId: packReports.packId, by: users.displayName, reason: packReports.reason, createdAt: packReports.createdAt })
        .from(packReports)
        .innerJoin(users, eq(packReports.userId, users.id))
        .orderBy(asc(packReports.createdAt)),
      db.select({ id: starPacks.id }).from(starPacks).where(eq(starPacks.status, "hidden")),
    ]);
    const ids = [...new Set([...reports.map((r) => r.packId), ...hidden.map((h) => h.id)])];
    if (!ids.length) return c.json([] as PackForReview[]);
    const packs = await db
      .select({ id: starPacks.id, slug: starPacks.slug, title: starPacks.title, status: starPacks.status, author: users.displayName })
      .from(starPacks)
      .innerJoin(users, eq(starPacks.userId, users.id))
      .where(inArray(starPacks.id, ids))
      .orderBy(desc(starPacks.id));
    const body: PackForReview[] = packs.map((p) => ({ ...p, reports: reports.filter((r) => r.packId === p.id).map(({ packId: _, ...r }) => r) }));
    return c.json(body.sort((a, b) => b.reports.length - a.reports.length));
  })

  /** Feature or hide a pack, or undo that. "dismiss" clears its reports. */
  .post("/packs/:id", async (c) => {
    listUnchanged(c);
    const actor = c.var.user!;
    const packId = intParam(c, "id");
    const action = (await jsonBody(c)).action as PackAction;
    const db = c.var.db;
    const [pack] = await db.select().from(starPacks).where(eq(starPacks.id, packId));
    if (!pack) fail(404, "Pack not found");
    let change: Partial<typeof starPacks.$inferInsert>;
    switch (action) {
      case "feature": {
        if (pack.status !== "published" || pack.featuredAt) fail(409, "Only a published pack that isn't featured yet can be featured");
        const listed = await db
          .select({ id: stars.id })
          .from(starPackStars)
          .innerJoin(stars, eq(starPackStars.starId, stars.id))
          .where(and(eq(starPackStars.packId, packId), isNull(stars.archivedAt)));
        if (listed.length < GAMES.packs.minStars) fail(409, `It has fewer than ${GAMES.packs.minStars} stars on the list`);
        change = { featuredAt: nowIso() };
        break;
      }
      case "unfeature":
        change = { featuredAt: null };
        break;
      case "hide":
        if (pack.status !== "published") fail(409, "That pack isn't published");
        change = { status: "hidden", featuredAt: null };
        break;
      case "unhide":
        if (pack.status !== "hidden") fail(409, "That pack isn't hidden");
        change = { status: "published" };
        break;
      case "dismiss":
        await db.delete(packReports).where(eq(packReports.packId, packId));
        return c.json({ ok: true });
      default:
        fail(400, "Unknown action");
    }
    await db.transaction(async (tx) => {
      await tx.update(starPacks).set({ ...change, updatedAt: nowIso() }).where(eq(starPacks.id, packId));
      if (action === "hide") await tx.delete(packReports).where(eq(packReports.packId, packId));
      await logAction(tx, actor.id, `pack.${action}`, { type: "pack", id: packId }, undefined, { title: pack.title });
    });
    return c.json({ ok: true });
  })

  /**
   * Sets the First Steps stars: all of them, in order, with how to reach each one. Every star that
   * changes is logged as star.update, so each change can be reverted from its history.
   */
  .put("/first-steps", async (c) => {
    const actor = c.var.user!;
    const body = await jsonBody(c);
    const max = GAMES.firstSteps.maxStarters;
    if (!Array.isArray(body.stars) || body.stars.length > max) fail(400, `Pick up to ${max} stars`);
    const wanted = new Map(
      (body.stars as unknown[]).map((s, i) => {
        if (!s || typeof s !== "object") fail(400, "Expected a list of stars");
        const star = s as Record<string, unknown>;
        return [idField(star, "starId"), { starterOrder: i + 1, howTo: text(star, "howTo", { max: GAMES.firstSteps.howToLength }) }];
      }),
    );
    if (wanted.size !== body.stars.length) fail(400, "A star is in there twice");
    await c.var.db.transaction(async (tx) => {
      const current = await tx
        .select({ id: stars.id, starterOrder: stars.starterOrder, howTo: stars.howTo })
        .from(stars)
        .where(or(isNotNull(stars.starterOrder), wanted.size ? inArray(stars.id, [...wanted.keys()]) : undefined));
      if ([...wanted.keys()].some((id) => !current.some((s) => s.id === id))) fail(404, "Star not found");
      const entries: Parameters<typeof logActions>[2] = [];
      const log = (id: number, before: unknown, after: unknown) => entries.push({ action: "star.update", entity: { type: "star", id }, before, after });
      const gone = current.filter((s) => !wanted.has(s.id));
      // How to reach it is kept, in case it comes back.
      if (gone.length) await tx.update(stars).set({ starterOrder: null }).where(inArray(stars.id, gone.map((s) => s.id)));
      for (const s of gone) log(s.id, { starterOrder: s.starterOrder }, { starterOrder: null });
      for (const s of current) {
        const next = wanted.get(s.id);
        if (!next) continue;
        const { before, after, changed } = diff({ starterOrder: s.starterOrder, howTo: s.howTo }, next);
        if (!changed) continue;
        await tx.update(stars).set(after).where(eq(stars.id, s.id));
        log(s.id, before, after);
      }
      if (entries.length) await logActions(tx, actor.id, entries);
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
