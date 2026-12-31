import { addDays, GAMES, hasRole, isBingoLevel, monthOf, otherSquare, seasonOf, utcDay, type BingoCardForReview, type EventPick, type GuessPick, type PackAction, type PackForReview, type TitleAction, type TitleForReview } from "@kaizo/shared";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, or } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { logAction, logActions } from "../../audit";
import { randomToken } from "../../auth/crypto";
import { requireFeature } from "../../auth/session";
import { gamesChanged, listUnchanged } from "../../cache";
import { bingoCards, bossFights, guessRounds, guessTotals, packReports, players, rewards, starEvents, starPacks, starPackStars, stars, submissions, userLooks, users } from "../../db/schema";
import { ensureEvents, pickStars } from "../../games/events";
import { ensureGuessDays, pickClip, upcomingClips } from "../../games/guess";
import { bingoStars, ensureCards } from "../../games/monthly";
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

  /** Sets this month's Bowser's health. If he has taken that much already, he falls. */
  .put("/boss", async (c) => {
    gamesChanged(c);
    const actor = c.var.user!;
    const { hp } = await jsonBody(c);
    if (typeof hp !== "number" || !Number.isInteger(hp) || hp < 100 || hp > 100_000) fail(400, "Health must be a whole number from 100 to 100,000");
    const month = monthOf(utcDay(Date.now()));
    await c.var.db.transaction(async (tx) => {
      const [fight] = await tx.select().from(bossFights).where(eq(bossFights.month, month));
      if (!fight) fail(404, "This month's fight hasn't started. Open the Bowser page first.");
      if (fight.defeatedAt) fail(409, "He has been beaten already");
      await tx.update(bossFights).set({ hp }).where(eq(bossFights.month, month));
      await logAction(tx, actor.id, "boss.set", { type: "boss", id: Number(month.replace("-", "")) }, { hp: fight.hp }, { hp, month });
    });
    return c.json({ ok: true });
  })

  /** Bingo cards of months that haven't started. */
  .get("/bingo", async (c) => {
    const today = utcDay(Date.now());
    return c.json((await ensureCards(c.var.db, today)).filter((x) => x.month > monthOf(today)) satisfies BingoCardForReview[]);
  })

  /** Swaps a square for another random one, before the month starts. */
  .post("/bingo/:month/:level/:index", async (c) => {
    listUnchanged(c);
    const actor = c.var.user!;
    const month = c.req.param("month");
    const level = c.req.param("level");
    const index = Number(c.req.param("index")); // 0 is the first square
    if (!isBingoLevel(level)) fail(404, "No such card");
    if (month <= monthOf(utcDay(Date.now()))) fail(409, "This month has started, so its cards are fixed");
    const db = c.var.db;
    const [card] = await db.select().from(bingoCards).where(and(eq(bingoCards.month, month), eq(bingoCards.level, level)));
    const old = card?.squares[index];
    if (!card || !old || old.type === "free") fail(404, "No such square");
    const square = otherSquare(level, card.squares, index, await bingoStars(db)) ?? fail(409, "No other square fits");
    await db.transaction(async (tx) => {
      await tx
        .update(bingoCards)
        .set({ squares: card.squares.map((s, i) => (i === index ? square : s)) })
        .where(and(eq(bingoCards.month, month), eq(bingoCards.level, level)));
      await logAction(tx, actor.id, "bingo.swap", { type: "bingo", id: Number(month.replace("-", "")) }, { square: old }, { square, month, level });
    });
    return c.json({ ok: true });
  })

  /** Titles players wrote, newest first, and who has been stopped from writing them. */
  .get("/titles", async (c) => {
    const rows = await c.var.db
      .select({ look: userLooks, account: users.displayName, slug: players.slug, player: players.displayName })
      .from(userLooks)
      .innerJoin(users, eq(userLooks.userId, users.id))
      .leftJoin(players, eq(users.playerId, players.id))
      .where(or(isNotNull(userLooks.title), eq(userLooks.titleBlocked, true)))
      .orderBy(desc(userLooks.titleSetAt))
      .limit(100);
    return c.json(
      rows.map((r): TitleForReview => ({ userId: r.look.userId, name: r.player ?? r.account, slug: r.slug, title: r.look.title, setAt: r.look.titleSetAt, blocked: r.look.titleBlocked })),
    );
  })

  /** Remove a title, or stop someone from setting any ("block" also removes it). What they bought stays theirs. */
  .post("/titles/:userId", async (c) => {
    gamesChanged(c);
    const actor = c.var.user!;
    const userId = intParam(c, "userId");
    const action = (await jsonBody(c)).action as TitleAction;
    if (!["remove", "block", "unblock"].includes(action)) fail(400, "Unknown action");
    await c.var.db.transaction(async (tx) => {
      const [look] = await tx.select().from(userLooks).where(eq(userLooks.userId, userId));
      if (!look || (action === "remove" && !look.title)) fail(404, "That account has no title");
      const change = action === "unblock" ? { titleBlocked: false } : { title: null, titleSetAt: null, ...(action === "block" ? { titleBlocked: true } : {}) };
      await tx.update(userLooks).set(change).where(eq(userLooks.userId, userId));
      await logAction(tx, actor.id, `title.${action}`, { type: "user", id: userId }, { title: look.title }, undefined);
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
