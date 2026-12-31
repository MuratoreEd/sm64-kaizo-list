import { compareStars, hasRole, starValue, weightNeeded, type HackSummary, type StarDetail, type StarSummary, type TierVote } from "@kaizo/shared";
import { and, count, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../app";
import { logAction } from "../audit";
import { requireUser } from "../auth/session";
import { cached } from "../cache";
import type { Db } from "../db/client";
import { hacks, images, levelHeaders, players, records, starHacks, stars, tierVotes, users } from "../db/schema";
import { settleFirstSteps } from "../games/firstSteps";
import { settleVote } from "../games/settle";
import { fail, intParam, jsonBody } from "../http";
import { headerImage } from "../images/headers";
import { levelKey } from "../levels";
import { applyConsensus, describeVote, parseVote, saveVote, voteSummaries } from "../votes";

type StarRow = typeof stars.$inferSelect;

/** Adds hacks, approved clear counts and points to a few star rows (see summarizeAll for the whole list). */
export async function summarize(db: Db, rows: StarRow[]): Promise<StarSummary[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  const [hackRows, clearRows] = await Promise.all([
    db
      .select({ starId: starHacks.starId, id: hacks.id, abbreviation: hacks.abbreviation, name: hacks.name })
      .from(starHacks)
      .innerJoin(hacks, eq(starHacks.hackId, hacks.id))
      .where(inArray(starHacks.starId, ids)),
    db
      .select({ starId: records.starId, n: count() })
      .from(records)
      .innerJoin(players, eq(records.playerId, players.id))
      .where(and(inArray(records.starId, ids), eq(records.status, "approved"), isNull(players.bannedAt)))
      .groupBy(records.starId),
  ]);

  const hacksByStar = new Map<number, HackSummary[]>();
  for (const { starId, ...hack } of hackRows) {
    hacksByStar.set(starId, [...(hacksByStar.get(starId) ?? []), hack]);
  }
  const clears = new Map(clearRows.map((r) => [r.starId, r.n]));
  return withDetails(rows, hacksByStar, clears);
}

/**
 * The same for the whole list. Turso bills every row a query touches, a joined table's lookups
 * included, so each table is read once on its own and they're put together here: about 12,000 rows
 * instead of the 22,000 the joins and GROUP BY read.
 */
async function summarizeAll(db: Db, rows: StarRow[]): Promise<StarSummary[]> {
  const [links, hackRows, clearRows, banned] = await Promise.all([
    db.select({ starId: starHacks.starId, hackId: starHacks.hackId }).from(starHacks),
    db.select({ id: hacks.id, abbreviation: hacks.abbreviation, name: hacks.name }).from(hacks),
    db.select({ starId: records.starId, playerId: records.playerId }).from(records).where(eq(records.status, "approved")),
    db.select({ id: players.id }).from(players).where(isNotNull(players.bannedAt)),
  ]);
  const hackById = new Map(hackRows.map((h) => [h.id, h]));
  const hacksByStar = new Map<number, HackSummary[]>();
  for (const { starId, hackId } of links) {
    const hack = hackById.get(hackId);
    if (hack) hacksByStar.set(starId, [...(hacksByStar.get(starId) ?? []), hack]);
  }
  const bannedIds = new Set(banned.map((p) => p.id));
  const clears = new Map<number, number>();
  for (const r of clearRows) if (!bannedIds.has(r.playerId)) clears.set(r.starId, (clears.get(r.starId) ?? 0) + 1);
  return withDetails(rows, hacksByStar, clears);
}

function withDetails(rows: StarRow[], hacksByStar: Map<number, HackSummary[]>, clears: Map<number, number>): StarSummary[] {
  return rows.map((s) => ({
    id: s.id,
    slug: s.slug,
    stage: s.stage,
    name: s.name,
    tier: s.tier,
    legacyTier: s.legacyTier,
    hacks: hacksByStar.get(s.id) ?? [],
    clearCount: clears.get(s.id) ?? 0,
    points: s.archivedAt ? null : starValue(s.tier),
    tierLocked: s.tierLocked,
    anchor: s.isAnchor,
  }));
}

/**
 * Every star on the list, hardest tier first and most-cleared first inside a tier (then by
 * stage and name), with hacks, clear counts and points. Stored; see src/cache.ts.
 */
export function activeStars(c: Context<AppEnv>): Promise<StarSummary[]> {
  return cached(c, "stars", async () => {
    const db = c.var.db;
    const rows = await db.select().from(stars).where(isNull(stars.archivedAt));
    return (await summarizeAll(db, rows)).sort(compareStars);
  });
}

/** The logged-in user's linked player, if they have one and aren't banned. */
async function votingPlayer(c: Context<AppEnv>) {
  const user = requireUser(c.var.user);
  const [row] = await c.var.db
    .select({ playerId: users.playerId, bannedAt: players.bannedAt })
    .from(users)
    .leftJoin(players, eq(users.playerId, players.id))
    .where(eq(users.id, user.id));
  if (row?.bannedAt) fail(403, "You're banned from the list.");
  return { user, playerId: row?.playerId ?? null };
}

export const starsRoute = new Hono<AppEnv>()
  .get("/", async (c) => {
    return c.json(await activeStars(c));
  })

  /** Your tier vote on a star, or null for no opinion. */
  .get("/:id{[0-9]+}/my-vote", async (c) => {
    const user = requireUser(c.var.user);
    const starId = intParam(c, "id");
    const [v] = await c.var.db
      .select()
      .from(tierVotes)
      .where(and(eq(tierVotes.userId, user.id), eq(tierVotes.starId, starId)));
    return c.json((v ? await describeVote(c.var.db, v) : null) satisfies TierVote | null);
  })

  /** Set (or replace) your tier vote on a star you've cleared. */
  .put("/:id{[0-9]+}/my-vote", async (c) => {
    const { user, playerId } = await votingPlayer(c);
    const starId = intParam(c, "id");
    const db = c.var.db;
    const [star] = await db.select({ archivedAt: stars.archivedAt }).from(stars).where(eq(stars.id, starId));
    if (!star || star.archivedAt) fail(404, "Star not found");
    const [clear] = playerId
      ? await db
          .select({ id: records.id })
          .from(records)
          .where(and(eq(records.starId, starId), eq(records.playerId, playerId), eq(records.status, "approved")))
      : [];
    if (!clear) fail(403, "You can vote on a star's tier once your clear of it is on the list.");
    const vote = await parseVote(db, await jsonBody(c), { starId, playerId });
    await db.transaction(async (tx) => {
      const [before] = await tx
        .select({ id: tierVotes.id })
        .from(tierVotes)
        .where(and(eq(tierVotes.userId, user.id), eq(tierVotes.starId, starId)));
      await saveVote(tx, user.id, starId, vote);
      if (!before) {
        await settleVote(tx, user.id, starId, clear.id);
        await settleFirstSteps(tx, user, playerId!);
      }
      await logAction(tx, user.id, "vote.set", { type: "star", id: starId }, undefined, vote);
      await applyConsensus(tx, [starId], user.id);
    });
    return c.json({ ok: true });
  })

  /** Withdraw your tier vote ("no opinion"). */
  .delete("/:id{[0-9]+}/my-vote", async (c) => {
    const user = requireUser(c.var.user);
    const starId = intParam(c, "id");
    await c.var.db.transaction(async (tx) => {
      const gone = await tx
        .delete(tierVotes)
        .where(and(eq(tierVotes.userId, user.id), eq(tierVotes.starId, starId)))
        .returning();
      if (!gone.length) return;
      await logAction(tx, user.id, "vote.clear", { type: "star", id: starId }, gone[0], undefined);
      await applyConsensus(tx, [starId], user.id);
    });
    return c.body(null, 204);
  })

  .get("/:slug", async (c) => {
    const db = c.var.db;
    // Mods also get banned players' clears (marked), so they can still order and edit them.
    const isMod = hasRole(c.var.user?.role, "mod");
    const [star] = await db.select().from(stars).where(eq(stars.slug, c.req.param("slug"))).limit(1);
    if (!star) return c.json({ error: "Star not found" }, 404);

    const [list, recs, votes] = await Promise.all([
      activeStars(c),
      db
        .select({ record: records, player: players })
        .from(records)
        .innerJoin(players, eq(records.playerId, players.id))
        .where(and(eq(records.starId, star.id), eq(records.status, "approved"), isMod ? undefined : isNull(players.bannedAt)))
        .orderBy(records.completionOrder, records.id),
      voteSummaries(c),
    ]);
    // Active stars come from the stored list (2 rows); archived ones aren't in it, so build theirs.
    const summary = (star.archivedAt === null ? list.find((s) => s.id === star.id) : undefined) ?? (await summarize(db, [star]))[0]!;
    // The header picture belongs to the level (stage + hacks), shared by its stars.
    const level = levelKey(summary.stage, summary.hacks.map((h) => h.id));
    const [[header], links] = await Promise.all([
      db
        .select({ imageId: levelHeaders.imageId, key: images.key, focusX: levelHeaders.focusX, focusY: levelHeaders.focusY })
        .from(levelHeaders)
        .innerJoin(images, eq(levelHeaders.imageId, images.id))
        .where(eq(levelHeaders.level, level)),
      db
        .select({ abbreviation: hacks.abbreviation, name: hacks.name, url: hacks.url })
        .from(hacks)
        .where(inArray(hacks.id, summary.hacks.map((h) => h.id)))
        .orderBy(hacks.abbreviation),
    ]);
    const downloads: StarDetail["downloads"] = [];
    for (const h of links) {
      if (h.url && !downloads.some((d) => d.url === h.url)) downloads.push({ name: h.name ?? h.abbreviation, url: h.url });
    }

    const body: StarDetail = {
      ...summary,
      archived: star.archivedAt !== null,
      starter: star.starterOrder !== null,
      howTo: star.howTo,
      description: star.description,
      videoUrl: star.videoUrl,
      sourceUrl: star.sourceUrl,
      downloads,
      headerImage: header ? headerImage(c, header.imageId, header.key, header.focusX, header.focusY) : null,
      levelStarCount: list.filter((s) => levelKey(s.stage, s.hacks.map((h) => h.id)) === level).length,
      votes: votes[star.id] ?? { count: 0, weight: 0, needed: weightNeeded(summary.clearCount), consensus: null },
      records: recs.map(({ record, player }) => ({
        id: record.id,
        videoUrl: record.videoUrl,
        completionOrder: record.completionOrder,
        achievedAt: record.achievedAt,
        status: record.status,
        player: {
          id: player.id,
          slug: player.slug,
          displayName: player.displayName,
          country: player.country,
          ...(player.bannedAt ? { banned: true } : {}),
        },
      })),
    };
    return c.json(body);
  });
